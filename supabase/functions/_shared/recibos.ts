// Mensajes al cliente por cada movimiento, por WhatsApp o SMS:
// - enviarRecibo: abono con CoDi (monto, folio, saldo y próxima fecha de pago). Lo llama
//   aplicarPago (webhook de Pey, consulta de respaldo y simular-pago).
// - enviarAvisoFiado: fiado recién anotado (monto, nota si es visible y saldo). Lo llama
//   avisar-fiado. Solo a teléfonos confirmados.
// Uno por movimiento (recibos.movimiento_id único). Nunca lanzan: el movimiento ya quedó
// registrado y el error se guarda en recibos.
import { adminClient } from "./supabase.ts";
import * as mensajes from "./mensajes.ts";
import { pesos } from "./validacion.ts";

const fechaCorta = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })
    .replace(".", "");

export function textoRecibo(o: {
  tienda: string; nombre: string; monto: number; folio: number | null; saldo: number;
  proximaFecha: string | null; url: string;
}): string {
  const nombre = o.nombre.trim().split(/\s+/)[0];
  const folio = o.folio ? ` (Folio ${String(o.folio).padStart(6, "0")})` : "";
  const estado = o.saldo <= 0
    ? "Quedaste al corriente, no debes nada."
    : `Debes ${pesos(o.saldo)}.` + (o.proximaFecha ? ` Próximo pago: ${fechaCorta(o.proximaFecha)}.` : "");
  return `${o.tienda}: Hola ${nombre}, recibimos tu abono de ${pesos(o.monto)} con CoDi${folio}. ${estado} Tu cuenta: ${o.url}`;
}

export function textoFiado(o: {
  tienda: string; nombre: string; monto: number; nota: string | null; saldo: number; url: string;
}): string {
  const nombre = o.nombre.trim().split(/\s+/)[0];
  const nota = o.nota?.replace(/\s+/g, " ").trim();
  return `${o.tienda}: Hola ${nombre}, te anotamos ${pesos(o.monto)}${nota ? ` (${nota})` : ""}. ` +
    `Ahora debes ${pesos(o.saldo)}. Tu cuenta: ${o.url}`;
}

export function enviarRecibo(movimientoId: string): Promise<boolean> {
  return enviar(movimientoId, "abono");
}

export function enviarAvisoFiado(movimientoId: string): Promise<boolean> {
  return enviar(movimientoId, "fiado");
}

/** Manda el mensaje del movimiento. Devuelve si salió. */
async function enviar(movimientoId: string, tipo: "abono" | "fiado"): Promise<boolean> {
  try {
    if (!mensajes.configurado()) return false;
    const db = adminClient();
    const { data: m, error: eM } = await db.from("movimientos")
      .select("id, cliente_id, monto_centavos, tipo, nota, nota_visible, cobros(folio), clientes(telefono_verificado_at)")
      .eq("id", movimientoId).maybeSingle();
    if (eM) throw eM;
    if (!m || m.tipo !== tipo) return false;
    const cliente = m.clientes as unknown as { telefono_verificado_at: string | null } | null;
    if (tipo === "fiado" && !cliente?.telefono_verificado_at) return false;

    const { data: s, error: eS } = await db.from("saldos_clientes")
      .select("tienda_id, nombre, telefono, token_publico, saldo_centavos, proxima_fecha_pago, whatsapp_permitido")
      .eq("cliente_id", m.cliente_id).maybeSingle();
    if (eS) throw eS;
    if (!s || !s.whatsapp_permitido) return false;

    const { data: t, error: eT } = await db.from("tiendas").select("nombre, es_demo").eq("id", s.tienda_id).single();
    if (eT) throw eT;
    if (!mensajes.puedeRecibir(s.telefono, t.es_demo)) return false;

    // Reserva el envío; si ya existe (aviso repetido), no se manda otro.
    const { data: fila, error: eIns } = await db.from("recibos").insert({
      tienda_id: s.tienda_id, cliente_id: m.cliente_id, movimiento_id: m.id, telefono: s.telefono,
      monto_centavos: m.monto_centavos, saldo_centavos: s.saldo_centavos,
    }).select("id").maybeSingle();
    if (eIns) {
      if (eIns.code === "23505") return false;
      throw eIns;
    }

    const url = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/c/${s.token_publico}`;
    const cobro = m.cobros as unknown as { folio: number | null } | null;
    const comun = { tienda: t.nombre, nombre: s.nombre, monto: m.monto_centavos, saldo: s.saldo_centavos, url };
    const texto = tipo === "fiado"
      ? textoFiado({ ...comun, nota: m.nota_visible ? m.nota : null })
      : textoRecibo({ ...comun, folio: cobro?.folio ?? null, proximaFecha: s.proxima_fecha_pago });
    try {
      const r = await mensajes.enviarMensaje(s.telefono, texto);
      await db.from("recibos").update({ estado: "enviado", canal: r.canal, proveedor_id: r.id, actualizado_at: new Date().toISOString() })
        .eq("id", fila!.id);
      return true;
    } catch (e) {
      await db.from("recibos").update({
        estado: "fallido", error: String((e as Error).message ?? e).slice(0, 300), actualizado_at: new Date().toISOString(),
      }).eq("id", fila!.id);
      return false;
    }
  } catch (e) {
    console.error("mensaje de movimiento", tipo, movimientoId, e);
    return false;
  }
}
