// Emitir un cobro CoDi: lo usan crear-cobro (tendero o cliente) y enviar-recordatorios
// (cobro automático). Marca expirados los pendientes anteriores, asigna folio, crea el
// Mensaje de Cobro en Pey y guarda la fila en cobros.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ErrorApi } from "./respuestas.ts";
import { pesos } from "./validacion.ts";
import type { CobroRow } from "./supabase.ts";
import * as pey from "./pey.ts";
import { cuentaParaCobrar } from "./cuentas.ts";

/** Tope opcional por cobro (secreto PEY_TOPE_CENTAVOS). */
export function revisarTope(monto: number): void {
  const tope = Number(Deno.env.get("PEY_TOPE_CENTAVOS") ?? "");
  if (Number.isFinite(tope) && tope > 0 && monto > tope) {
    throw new ErrorApi(400, "TOPE_CODI", `CoDi permite cobrar hasta ${pesos(tope)} por operación.`);
  }
}

export async function emitirCobro(db: SupabaseClient, o: {
  tiendaId: string;
  tiendaNombre: string;
  clienteId: string;
  monto: number;
  /** Con teléfono: Mensaje de Cobro al celular (/codi/pn). Sin él: QR. */
  telefono: string | null;
  origen: "tienda" | "cliente";
  /** Segundos de vigencia (mínimo de Pey: 360). Por omisión, 10 min. */
  expiracionS?: number;
}): Promise<CobroRow> {
  revisarTope(o.monto);
  // Directo a la cuenta de la tienda; sin cuenta activa no se cobra (salvo la tienda demo).
  const { puede, cuenta } = await cuentaParaCobrar(db, o.tiendaId);
  if (!puede) {
    throw new ErrorApi(409, "CUENTA_INACTIVA", o.origen === "tienda"
      ? "Activa tu cuenta en Ajustes para recibir pagos."
      : "Tu tienda todavía no activa sus pagos con CoDi. Muy pronto podrás abonar aquí.");
  }

  // Un pendiente a la vez: Pey no cancela, así que los anteriores solo se marcan expirados.
  const { data: pendientes, error: ePend } = await db.from("cobros").select("id, pey_id")
    .eq("cliente_id", o.clienteId).eq("estado", "pendiente");
  if (ePend) throw ePend;
  for (const c of pendientes ?? []) {
    if (c.pey_id) {
      try {
        await pey.cancelarCobro(c.pey_id);
      } catch (e) {
        console.error("no se pudo cancelar en Pey", c.pey_id, e);
      }
    }
    const { error } = await db.from("cobros").update({ estado: "expirado" })
      .eq("id", c.id).eq("estado", "pendiente");
    if (error) throw error;
  }

  const id = crypto.randomUUID();
  // Folio legible: concepto "Tienda - Folio 000123" (máx. 40) y referencia numérica.
  const { data: folio, error: eFolio } = await db.rpc("siguiente_folio");
  if (eFolio) throw eFolio;
  const sufijo = ` - Folio ${String(folio).padStart(6, "0")}`;
  const nombreTienda = (o.tiendaNombre || "Tienda").slice(0, 40 - sufijo.length).trim();
  let creado: pey.CobroPey;
  try {
    creado = await pey.crearCobro({
      monto_centavos: o.monto,
      referencia: id,
      concepto: `${nombreTienda}${sufijo}`,
      telefono: o.telefono,
      numRef: String(Number(folio) % 10_000_000),
      expiracionS: o.expiracionS,
      cuentaPeyId: cuenta?.pey_id ?? null,
    });
  } catch (e) {
    if (e instanceof ErrorApi) throw e;
    console.error("Pey no respondió", e);
    throw new ErrorApi(502, "PEY_NO_RESPONDE", "No se pudo generar el cobro, intenta de nuevo.");
  }

  const { data: cobro, error: eIns } = await db.from("cobros").insert({
    id,
    folio,
    tienda_id: o.tiendaId,
    cliente_id: o.clienteId,
    monto_centavos: o.monto,
    estado: "pendiente",
    pey_id: creado.pey_id,
    qr_contenido: creado.qr_contenido ?? null,
    qr_imagen_url: creado.qr_imagen_url ?? null,
    link: creado.link ?? null,
    origen: o.origen,
    cuenta_cobro_id: cuenta?.id ?? null,
    expira_at: creado.expira_at ?? null,
  }).select("*").single();
  if (eIns) throw eIns;
  return cobro as CobroRow;
}
