// Google Wallet: pase genérico con el saldo del cliente.
//
// Secretos (supabase secrets):
//   GOOGLE_WALLET_ISSUER_ID   id del emisor (consola de Google Pay & Wallet)
//   GOOGLE_WALLET_SA_EMAIL    correo de la cuenta de servicio con acceso al emisor
//   GOOGLE_WALLET_SA_KEY      llave privada PEM de esa cuenta de servicio
//   APP_URL                   URL pública del front (links /c/:token y "origins")
//   WALLET_COLOR              color de fondo del pase, #rrggbb (opcional)
//   WALLET_LOGO_URL           logo https del pase (opcional)
//   WALLET_CLASE              sufijo de la clase del pase (opcional, por omisión "cartoncito_v1")
//
// Referencia: Google Wallet API, Generic passes (JWT "savetowallet" y REST walletobjects/v1).
import { adminClient } from "./supabase.ts";
import { ErrorApi } from "./respuestas.ts";
import { pesos } from "./validacion.ts";

const env = (k: string) => Deno.env.get(k) ?? "";

export function walletConfigurado(): boolean {
  return !!(env("GOOGLE_WALLET_ISSUER_ID") && env("GOOGLE_WALLET_SA_EMAIL") && env("GOOGLE_WALLET_SA_KEY") && env("APP_URL"));
}

function exigirConfig() {
  if (!walletConfigurado()) {
    throw new ErrorApi(501, "WALLET_NO_CONFIGURADO", "Google Wallet todavía no está configurado en esta tienda.");
  }
}

const idClase = () => `${env("GOOGLE_WALLET_ISSUER_ID")}.${env("WALLET_CLASE") || "cartoncito_v1"}`;
const idObjeto = (clienteId: string) => `${env("GOOGLE_WALLET_ISSUER_ID")}.cliente_${clienteId.replaceAll("-", "_")}`;
const appUrl = () => env("APP_URL").replace(/\/+$/, "");

// ---------------------------------------------------------------- firma RS256

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlTexto = (s: string) => b64url(new TextEncoder().encode(s));

let llave: CryptoKey | null = null;
async function llavePrivada(): Promise<CryptoKey> {
  if (llave) return llave;
  const pem = env("GOOGLE_WALLET_SA_KEY").replace(/\\n/g, "\n");
  const cuerpo = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(cuerpo), (c) => c.charCodeAt(0));
  llave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  return llave;
}

async function firmarJwt(claims: Record<string, unknown>): Promise<string> {
  const encabezado = b64urlTexto(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const cuerpo = b64urlTexto(JSON.stringify(claims));
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await llavePrivada(), new TextEncoder().encode(`${encabezado}.${cuerpo}`));
  return `${encabezado}.${cuerpo}.${b64url(new Uint8Array(firma))}`;
}

// ---------------------------------------------------------------- OAuth para la API REST

let token: { valor: string; vence: number } | null = null;
async function tokenAcceso(): Promise<string> {
  if (token && token.vence > Date.now() + 60_000) return token.valor;
  const ahora = Math.floor(Date.now() / 1000);
  const asercion = await firmarJwt({
    iss: env("GOOGLE_WALLET_SA_EMAIL"),
    scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    aud: "https://oauth2.googleapis.com/token",
    iat: ahora,
    exp: ahora + 3600,
  });
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: asercion }),
  });
  if (!r.ok) throw new Error(`OAuth de Google respondió ${r.status}: ${await r.text()}`);
  const d = await r.json();
  token = { valor: d.access_token, vence: Date.now() + d.expires_in * 1000 };
  return token.valor;
}

const API = "https://walletobjects.googleapis.com/walletobjects/v1";

// ---------------------------------------------------------------- contenido del pase

interface DatosPase {
  clienteId: string;
  token: string;
  tienda: string;
  cliente: string;
  nivel: string;
  saldoCentavos: number;
  proximaFecha: string | null;
  diasAtraso: number;
}

async function datosPorToken(tokenPublico: string): Promise<DatosPase> {
  const db = adminClient();
  const { data, error } = await db.rpc("cartoncito_publico", { p_token: tokenPublico });
  if (error) throw error;
  if (!data) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");
  const { data: c } = await db.from("clientes").select("id").eq("token_publico", tokenPublico).single();
  const d = data as {
    tienda: { nombre: string };
    cliente: { nombre: string; nivel: string; proxima_fecha_pago: string | null; dias_atraso: number };
    saldo_centavos: number;
  };
  return {
    clienteId: c!.id,
    token: tokenPublico,
    tienda: d.tienda.nombre,
    cliente: d.cliente.nombre,
    nivel: d.cliente.nivel,
    saldoCentavos: d.saldo_centavos,
    proximaFecha: d.cliente.proxima_fecha_pago,
    diasAtraso: d.cliente.dias_atraso ?? 0,
  };
}

const texto = (valor: string) => ({ defaultValue: { language: "es-MX", value: valor } });

function fechaLarga(iso: string | null): string {
  if (!iso) return "Sin fecha";
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function clase() {
  return {
    id: idClase(),
    // Diseño de la tarjeta: fila con saldo y próximo pago.
    classTemplateInfo: {
      cardTemplateOverride: {
        cardRowTemplateInfos: [{
          twoItems: {
            startItem: { firstValue: { fields: [{ fieldPath: "object.textModulesData['saldo']" }] } },
            endItem: { firstValue: { fields: [{ fieldPath: "object.textModulesData['pago']" }] } },
          },
        }],
      },
    },
  };
}

function objeto(p: DatosPase) {
  const link = `${appUrl()}/c/${p.token}`;
  const saldo = p.saldoCentavos < 0 ? `A favor ${pesos(-p.saldoCentavos)}` : pesos(p.saldoCentavos);
  const pago = p.diasAtraso > 0 ? `Atrasado ${p.diasAtraso} d` : fechaLarga(p.proximaFecha);
  const o: Record<string, unknown> = {
    id: idObjeto(p.clienteId),
    classId: idClase(),
    state: "ACTIVE",
    cardTitle: texto(p.tienda),
    subheader: texto(p.nivel),
    header: texto(p.cliente),
    hexBackgroundColor: /^#[0-9a-fA-F]{6}$/.test(env("WALLET_COLOR")) ? env("WALLET_COLOR") : "#121037",
    textModulesData: [
      { id: "saldo", header: "Saldo", body: saldo },
      { id: "pago", header: "Próximo pago", body: pago },
    ],
    barcode: { type: "QR_CODE", value: link, alternateText: "Abre tu cuenta" },
    linksModuleData: { uris: [{ id: "abonar", uri: link, description: "Ver saldo y abonar con CoDi" }] },
  };
  if (env("WALLET_LOGO_URL")) {
    o.logo = { sourceUri: { uri: env("WALLET_LOGO_URL") }, contentDescription: texto(p.tienda) };
  }
  return o;
}

// ---------------------------------------------------------------- API pública del módulo

/** Link "Agregar a Google Wallet" con el pase del cliente del token. */
export async function linkGuardar(tokenPublico: string): Promise<string> {
  exigirConfig();
  const p = await datosPorToken(tokenPublico);
  const jwt = await firmarJwt({
    iss: env("GOOGLE_WALLET_SA_EMAIL"),
    aud: "google",
    typ: "savetowallet",
    origins: [appUrl()],
    payload: { genericClasses: [clase()], genericObjects: [objeto(p)] },
  });
  await adminClient().from("clientes").update({ wallet_object_id: idObjeto(p.clienteId) }).eq("id", p.clienteId);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/**
 * Actualiza el pase del cliente si ya lo guardó. Nunca lanza: un error de
 * Google Wallet no debe tumbar un pago ni un fiado.
 */
export async function actualizarPase(clienteId: string): Promise<void> {
  try {
    if (!walletConfigurado()) return;
    const { data: c } = await adminClient().from("clientes")
      .select("token_publico, wallet_object_id, activo").eq("id", clienteId).maybeSingle();
    if (!c?.wallet_object_id || !c.activo) return;
    const p = await datosPorToken(c.token_publico);
    const r = await fetch(`${API}/genericObject/${encodeURIComponent(c.wallet_object_id)}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${await tokenAcceso()}`, "Content-Type": "application/json" },
      body: JSON.stringify(objeto(p)),
    });
    // 404: el cliente generó el link pero no lo guardó; no es error.
    if (!r.ok && r.status !== 404) console.error("Wallet PATCH", r.status, await r.text());
  } catch (e) {
    console.error("No se pudo actualizar el pase de Wallet", e);
  }
}
