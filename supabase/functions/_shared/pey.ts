// Adaptador de Pey. Todo acceso a Pey pasa por aquí (docs/contratos.md §4, docs/pey.md).
//
// Modos (secreto PEY_MODO):
//   simulado   desarrollo local: no llama a Pey; los pagos se aplican con simular-pago.
//   produccion API real de Pey (https://api.pey.mx). Pey no tiene sandbox: se prueba
//              en producción con montos pequeños.
// "sandbox" se trata como produccion (Pey no ofrece entorno de pruebas).
import { ErrorApi } from "./respuestas.ts";

export type Modo = "simulado" | "produccion";

export interface CobroPey {
  pey_id: string;
  qr_contenido?: string | null;
  qr_imagen_url?: string | null;
  link?: string | null;
  expira_at?: string | null;
}

export interface AvisoPey {
  pey_id: string | null; // null = evento que no es un pago (se ignora)
  transaccion: string | null;
  monto_pagado_centavos: number | null;
  tipo: string;
  payload: unknown;
}

export interface PagoConsultado {
  transaccion: string;
  monto_centavos: number;
}

export const modo: Modo = (() => {
  const m = (Deno.env.get("PEY_MODO") ?? "simulado").trim().toLowerCase();
  return m === "produccion" || m === "sandbox" ? "produccion" : "simulado";
})();

// Simular solo existe en desarrollo: las bases piden cobros CoDi reales.
export const puedeSimular = modo === "simulado";

const API = "https://api.pey.mx";
const EXPIRACION_S = 600; // 10 min (mínimo de Pey: 360)

async function llamarPey(metodo: "GET" | "POST", ruta: string, cuerpo?: unknown) {
  const llave = Deno.env.get("PEY_API_KEY") ?? "";
  if (!llave) throw new ErrorApi(501, "PEY_PENDIENTE", "Falta configurar la llave de Pey.");
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json", Accept: "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  let datos: Record<string, unknown> = {};
  try { datos = texto ? JSON.parse(texto) : {}; } catch { /* respuesta no JSON */ }
  if (!r.ok) {
    console.error(`Pey ${metodo} ${ruta} -> ${r.status}`, texto.slice(0, 500));
    if (r.status === 429) throw new ErrorApi(429, "PEY_LIMITE", "Pey está ocupado, intenta en un momento.");
    throw new ErrorApi(502, "PEY_NO_RESPONDE", "No se pudo generar el cobro, intenta de nuevo.");
  }
  return datos;
}

const aPesos = (centavos: number) => Math.round(centavos) / 100;
const aCentavos = (pesos: unknown) => (typeof pesos === "number" && Number.isFinite(pesos) ? Math.round(pesos * 100) : null);
// Concepto para CoDi: sin acentos ni símbolos raros, máximo 40 caracteres.
const concepto40 = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .,#\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
// +525512345678 -> 5512345678
const diezDigitos = (tel: string) => tel.replace(/\D/g, "").slice(-10);

/**
 * Crea un Mensaje de Cobro CoDi.
 * Sin teléfono: QR (POST /codi/qr). Con teléfono: notificación al celular (POST /codi/pn).
 */
export async function crearCobro(
  { monto_centavos, referencia, concepto, telefono, numRef, expiracionS }:
    {
      monto_centavos: number; referencia: string; concepto: string; telefono?: string | null; numRef?: string;
      /** Vigencia en segundos (mínimo 360). Por omisión, EXPIRACION_S. */
      expiracionS?: number;
    },
): Promise<CobroPey> {
  const expiracion = Math.max(360, Math.round(expiracionS ?? EXPIRACION_S));
  const expira_at = new Date(Date.now() + expiracion * 1000).toISOString();

  if (modo === "simulado") {
    const pey_id = "sim_" + crypto.randomUUID();
    return { pey_id, qr_contenido: telefono ? null : `SIMULADO|${pey_id}|${monto_centavos}`, qr_imagen_url: null, link: null, expira_at };
  }

  const metadata = { cobro_id: referencia };
  // numRef: 1 a 7 dígitos; los bancos lo muestran como "Referencia".
  const ref = numRef && /^[0-9]{1,7}$/.test(numRef) ? { numRef } : {};
  if (telefono) {
    const d = await llamarPey("POST", "/codi/pn", {
      amount: aPesos(monto_centavos),
      phoneNumber: diezDigitos(telefono),
      concept: concepto40(concepto),
      expiration: expiracion,
      ...ref,
      metadata,
    });
    if (typeof d.transactionId !== "string") throw new ErrorApi(502, "PEY_NO_RESPONDE", "No se pudo enviar el cobro al celular.");
    return { pey_id: d.transactionId, qr_contenido: null, qr_imagen_url: null, link: null, expira_at };
  }

  const d = await llamarPey("POST", "/codi/qr", {
    amount: aPesos(monto_centavos),
    concept: concepto40(concepto),
    expiration: expiracion,
    generateImage: false,
    ...ref,
    metadata,
  });
  if (typeof d.id !== "string" || typeof d.qrString !== "string") {
    throw new ErrorApi(502, "PEY_NO_RESPONDE", "No se pudo generar el cobro, intenta de nuevo.");
  }
  return { pey_id: d.id, qr_contenido: d.qrString, qr_imagen_url: null, link: null, expira_at };
}

/** Pey no tiene endpoint de cancelación: el cobro se marca expirado en Cartoncito y el QR muere a los 10 min. */
export async function cancelarCobro(_pey_id: string): Promise<{ cancelado: boolean }> {
  return { cancelado: modo === "simulado" };
}

// Los transactionId de Pey son ULID (26 caracteres); los QR usan el IDC de Banxico.
const esUlid = (s: string) => /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(s);

/** Pagos confirmados de un cobro (respaldo del webhook). */
export async function consultarPagos(pey_id: string): Promise<PagoConsultado[]> {
  if (modo === "simulado") return [];
  if (esUlid(pey_id)) {
    const t = await llamarPey("GET", `/transaction/${encodeURIComponent(pey_id)}`);
    const monto = aCentavos(t.amount);
    return t.status === "PAID" && monto ? [{ transaccion: String(t.id ?? pey_id), monto_centavos: monto }] : [];
  }
  const d = await llamarPey("GET", `/transaction/codi/qr/${encodeURIComponent(pey_id)}`);
  const items = Array.isArray(d.items) ? d.items as Record<string, unknown>[] : [];
  return items
    .filter((t) => t.status === "PAID" && typeof t.id === "string")
    .map((t) => ({ transaccion: t.id as string, monto_centavos: aCentavos(t.amount) ?? 0 }))
    .filter((p) => p.monto_centavos > 0);
}

// ---------------------------------------------------------------- webhooks

function igualSeguro(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let r = 0;
  for (let i = 0; i < ea.length; i++) r |= ea[i] ^ eb[i];
  return r === 0;
}

/**
 * Standard Webhooks (https://www.standardwebhooks.com): HMAC-SHA256 con el secreto
 * (whsec_<base64>) sobre `${webhook-id}.${webhook-timestamp}.${cuerpo}`; el header
 * webhook-signature trae una o más firmas `v1,<base64>` separadas por espacios.
 */
async function firmaValida(req: Request, cuerpo: string): Promise<boolean> {
  const secreto = Deno.env.get("PEY_WEBHOOK_SECRET") ?? "";
  const id = req.headers.get("webhook-id") ?? "";
  const ts = req.headers.get("webhook-timestamp") ?? "";
  const firmas = req.headers.get("webhook-signature") ?? "";
  if (!secreto || !id || !ts || !firmas) return false;
  const segundos = Number(ts);
  if (!Number.isFinite(segundos) || Math.abs(Date.now() / 1000 - segundos) > 300) return false;
  let llaveBytes: Uint8Array;
  try {
    llaveBytes = Uint8Array.from(atob(secreto.replace(/^whsec_/, "")), (c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  const llave = await crypto.subtle.importKey("raw", llaveBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", llave, new TextEncoder().encode(`${id}.${ts}.${cuerpo}`));
  const esperada = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return firmas.split(" ").some((f) => {
    const [version, firma] = f.split(",");
    return version === "v1" && !!firma && igualSeguro(firma, esperada);
  });
}

/** Verifica y normaliza un aviso. null = firma inválida. */
export async function verificarWebhook(req: Request): Promise<AvisoPey | null> {
  const cuerpo = await req.text();

  if (modo === "simulado") {
    // Formato propio para pruebas locales: header x-webhook-secret y {pey_id, monto_pagado_centavos}.
    const secreto = Deno.env.get("PEY_WEBHOOK_SECRET") ?? "";
    if (!secreto || !igualSeguro(secreto, req.headers.get("x-webhook-secret") ?? "")) return null;
    let c: Record<string, unknown>;
    try { c = JSON.parse(cuerpo); } catch { return null; }
    if (typeof c?.pey_id !== "string" || !c.pey_id) return null;
    const m = c.monto_pagado_centavos;
    return {
      pey_id: c.pey_id,
      transaccion: typeof c.transaccion === "string" ? c.transaccion : null,
      monto_pagado_centavos: typeof m === "number" && Number.isInteger(m) && m > 0 ? m : null,
      tipo: typeof c.tipo === "string" ? c.tipo : "pago",
      payload: c,
    };
  }

  if (!(await firmaValida(req, cuerpo))) return null;
  let e: Record<string, unknown>;
  try { e = JSON.parse(cuerpo); } catch { return null; }
  const tipo = typeof e.type === "string" ? e.type : "desconocido";
  const transaccion = typeof e.transactionId === "string" ? e.transactionId : null;
  const monto = aCentavos(e.amount);

  if (tipo === "codi.qr.payment_received" && typeof e.codiQrId === "string") {
    return { pey_id: e.codiQrId, transaccion, monto_pagado_centavos: monto, tipo, payload: e };
  }
  if (tipo === "codi.pn.payment_received" && transaccion) {
    // El push se guarda con su transactionId como pey_id.
    return { pey_id: transaccion, transaccion, monto_pagado_centavos: monto, tipo, payload: e };
  }
  // Otros eventos (payment_link, bank.account.updated…): válidos pero no son abonos.
  return { pey_id: null, transaccion, monto_pagado_centavos: null, tipo, payload: e };
}

export async function simularPago(_pey_id: string): Promise<void> {
  // En `simulado` la función simular-pago llama directo a registrar_pago.
  throw new ErrorApi(403, "NO_DISPONIBLE", "Simular pagos solo existe en desarrollo.");
}
