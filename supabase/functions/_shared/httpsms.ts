// httpSMS (https://httpsms.com): el SMS sale de un Android con la app de httpSMS y su SIM.
// API: POST https://api.httpsms.com/v1/messages/send con cabecera x-api-key.
// Webhooks: Authorization: Bearer <JWT HS256 firmado con la "signing key" del webhook>.
//
// Secretos:
//   HTTPSMS_API_KEY      llave de la cuenta (httpsms.com/settings), no la del teléfono
//   HTTPSMS_FROM         número del Android que envía, en E.164 (+52…)
//   HTTPSMS_WEBHOOK_KEY  signing key del webhook
//   HTTPSMS_PERMITIDOS   opcional: lista separada por comas de números E.164. Si existe,
//                        SOLO se envía a esos números (modo prueba: el demo tiene teléfonos ficticios).

const API = "https://api.httpsms.com/v1";

export const configurado = () => !!Deno.env.get("HTTPSMS_API_KEY") && !!Deno.env.get("HTTPSMS_FROM");

export function permitidos(): Set<string> | null {
  const lista = (Deno.env.get("HTTPSMS_PERMITIDOS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return lista.length ? new Set(lista) : null;
}

/**
 * ¿Se le puede mandar SMS a este número?
 * - Con HTTPSMS_PERMITIDOS: solo a los de la lista (modo prueba).
 * - Sin lista: a todos, EXCEPTO desde la tienda demo, cuyos teléfonos son ficticios
 *   y los evaluadores pueden capturar cualquiera. El demo solo envía a números de la lista.
 */
export function puedeRecibir(telefono: string, esDemo = false): boolean {
  const p = permitidos();
  if (p) return p.has(telefono);
  return !esDemo;
}

/** Texto en GSM-7 (sin acentos ni símbolos raros) para que quepa en menos segmentos. */
export function textoSms(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[¿¡]/g, "").replace(/[^\x20-\x7E\n]/g, "");
}

export async function enviarSms(to: string, content: string, requestId?: string): Promise<{ id: string }> {
  const res = await fetch(`${API}/messages/send`, {
    method: "POST",
    headers: {
      "x-api-key": Deno.env.get("HTTPSMS_API_KEY")!,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ from: Deno.env.get("HTTPSMS_FROM"), to, content: textoSms(content), request_id: requestId }),
  });
  const cuerpo = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`httpSMS POST /messages/send -> ${res.status}`, JSON.stringify(cuerpo).slice(0, 500));
    throw new Error(cuerpo?.message || `httpSMS ${res.status}`);
  }
  const id = cuerpo?.data?.id;
  if (!id) throw new Error("httpSMS no devolvió id del mensaje");
  return { id };
}

const b64url = (s: string) => {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b + "=".repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0));
};

/** Verifica el JWT HS256 que httpSMS manda en Authorization. */
export async function webhookValido(req: Request): Promise<boolean> {
  const llave = Deno.env.get("HTTPSMS_WEBHOOK_KEY");
  if (!llave) return false;
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const partes = jwt.split(".");
  if (partes.length !== 3) return false;
  try {
    const cabecera = JSON.parse(new TextDecoder().decode(b64url(partes[0])));
    if (cabecera.alg !== "HS256") return false;
    const clave = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(llave), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "HMAC", clave, b64url(partes[2]), new TextEncoder().encode(`${partes[0]}.${partes[1]}`),
    );
    if (!ok) return false;
    const datos = JSON.parse(new TextDecoder().decode(b64url(partes[1])));
    if (typeof datos.exp === "number" && datos.exp * 1000 < Date.now() - 60_000) return false;
    return true;
  } catch {
    return false;
  }
}
