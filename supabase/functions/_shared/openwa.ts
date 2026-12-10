// OpenWA (https://github.com/rmyndharis/OpenWA): pasarela de WhatsApp propia, no oficial.
// API: POST {OPENWA_URL}/api/sessions/{sesión}/messages/send-text con cabecera X-API-Key.
// Webhooks: X-OpenWA-Signature: sha256=<HMAC-SHA256 hex del cuerpo crudo>.
//
// Secretos:
//   OPENWA_URL             https://… (sin /api)
//   OPENWA_SESSION         id de la sesión con WhatsApp conectado
//   OPENWA_API_KEY         llave con rol operator, limitada a esa sesión
//   OPENWA_WEBHOOK_SECRET  secreto del webhook (mínimo 16 caracteres)

const ESPERA_MS = 12_000;

export const configurado = () =>
  !!Deno.env.get("OPENWA_URL") && !!Deno.env.get("OPENWA_SESSION") && !!Deno.env.get("OPENWA_API_KEY");

/** +525512345678 -> 525512345678@c.us. OpenWA resuelve la variante 521 de México. */
const chatId = (telefono: string) => `${telefono.replace(/\D/g, "")}@c.us`;

/** 5215512345678@c.us / 525512345678 -> +525512345678. null si no es un teléfono (p. ej. @lid). */
export function telefonoDeChat(id: unknown): string | null {
  if (typeof id !== "string" || !id) return null;
  const [local, servidor] = id.split("@");
  if (servidor && servidor !== "c.us" && servidor !== "s.whatsapp.net") return null;
  const n = local.split(":")[0].replace(/\D/g, "");
  if (n.length < 8 || n.length > 15) return null;
  return `+${/^521\d{10}$/.test(n) ? `52${n.slice(3)}` : n}`;
}

export async function enviarWhatsApp(telefono: string, texto: string): Promise<{ id: string }> {
  const base = Deno.env.get("OPENWA_URL")!.replace(/\/+$/, "").replace(/\/api$/, "");
  const sesion = encodeURIComponent(Deno.env.get("OPENWA_SESSION")!);
  const res = await fetch(`${base}/api/sessions/${sesion}/messages/send-text`, {
    method: "POST",
    headers: { "X-API-Key": Deno.env.get("OPENWA_API_KEY")!, "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: chatId(telefono), text: texto, linkPreview: false }),
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  const cuerpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`OpenWA ${res.status}: ${String(cuerpo?.message ?? "sin detalle").slice(0, 200)}`);
  if (!cuerpo?.messageId) throw new Error("OpenWA no devolvió messageId");
  return { id: String(cuerpo.messageId) };
}

/** Verifica la firma sobre el cuerpo crudo (crypto.subtle.verify compara en tiempo constante). */
export async function webhookValido(crudo: string, firma: string | null): Promise<boolean> {
  const secreto = Deno.env.get("OPENWA_WEBHOOK_SECRET");
  const hex = /^sha256=([0-9a-f]{64})$/i.exec(firma ?? "")?.[1];
  if (!secreto || !hex) return false;
  const te = new TextEncoder();
  const clave = await crypto.subtle.importKey("raw", te.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", clave, Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16)), te.encode(crudo));
}
