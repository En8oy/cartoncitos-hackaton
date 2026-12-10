// enviar-recordatorios: manda por WhatsApp (OpenWA) o SMS (httpSMS, respaldo) los recordatorios de hoy.
// - Con la cabecera x-recordatorios-secreto (pg_cron, 10:00 CDMX): todas las tiendas.
// - Con sesión de tendero: solo su tienda (botón "Enviar recordatorios de hoy").
// Un recordatorio por cliente, tipo y día (tabla recordatorios). Solo clientes con consentimiento.
// Cobro automático: el día de pago y en los avisos de atraso, si la tienda lo tiene activo,
// antes del mensaje se le manda al cliente un Mensaje de Cobro CoDi a su celular (Pey /codi/pn)
// por lo que debía pagar a hoy; el mensaje le avisa que lo apruebe en la app de su banco.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson } from "../_shared/validacion.ts";
import { adminClient, tiendaDeSesion } from "../_shared/supabase.ts";
import * as mensajes from "../_shared/mensajes.ts";
import { pesos } from "../_shared/validacion.ts";
import { emitirCobro } from "../_shared/cobros.ts";
import { cuentaParaCobrar, sincronizarPendientes } from "../_shared/cuentas.ts";
import type { CobroRow } from "../_shared/supabase.ts";

interface Candidato {
  tienda_id: string;
  tienda_nombre: string;
  es_demo: boolean;
  cobro_automatico: boolean;
  cliente_id: string;
  nombre: string;
  telefono: string;
  token_publico: string;
  saldo_centavos: number;
  /** Lo que debía pagar a hoy; solo en 'dia' y 'atraso'. */
  monto_cobro_centavos: number | null;
  tipo: "previo" | "dia" | "atraso";
  dias_atraso: number;
  fecha: string;
}

// Vigencia del cobro automático: 1 h para que alcance a verlo. Si Pey la rechaza, 10 min.
const VIGENCIA_AUTOMATICO_S = 3600;

const horaMx = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit", hour12: false });

function mensaje(c: Candidato, cobro: CobroRow | null | undefined, puedePagar: boolean): string {
  const url = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/c/${c.token_publico}`;
  const nombre = c.nombre.trim().split(/\s+/)[0];
  const cuando = c.tipo === "previo"
    ? "mañana te toca abonar"
    : c.tipo === "dia"
    ? "hoy te toca abonar"
    : `llevas ${c.dias_atraso} días de atraso`;
  if (cobro) {
    const hasta = cobro.expira_at ? ` antes de las ${horaMx(cobro.expira_at)}` : "";
    return `${c.tienda_nombre}: Hola ${nombre}, ${cuando}. Te enviamos un cobro CoDi por ${pesos(cobro.monto_centavos)} ` +
      `a la app de tu banco; apruébalo${hasta}. Tu cuenta: ${url} Para no recibir más, responde BAJA.`;
  }
  return `${c.tienda_nombre}: Hola ${nombre}, ${cuando}. Debes ${pesos(c.saldo_centavos)}. ` +
    `${puedePagar ? "Abona con CoDi aquí" : "Tu cuenta"}: ${url} Para no recibir más, responde BAJA.`;
}

Deno.serve(manejar(async (req) => {
  const secreto = Deno.env.get("RECORDATORIOS_SECRETO") ?? "";
  const porCron = !!secreto && req.headers.get("x-recordatorios-secreto") === secreto;
  const body = await leerJson(req).catch(() => ({} as Record<string, unknown>));

  // Revisión diaria de las cuentas de cobro en trámite (antes que los mensajes: no depende de ellos).
  if (porCron && body.prueba === undefined) {
    await sincronizarPendientes(adminClient()).then((r) => console.log("cuentas de cobro", JSON.stringify(r)), (e) => console.error("cuentas de cobro", e));
  }

  if (!mensajes.configurado()) {
    throw new ErrorApi(501, "SMS_PENDIENTE", "Los mensajes todavía no están configurados.");
  }

  // Mensaje de prueba (solo operación, con el secreto): { "prueba": "+52…" }.
  if (porCron && typeof body.prueba === "string") {
    if (!/^\+[1-9][0-9]{7,14}$/.test(body.prueba)) throw new ErrorApi(400, "ENTRADA_INVALIDA", "Número inválido.");
    const r = await mensajes.enviarMensaje(body.prueba, "Cartoncitos: mensaje de prueba. Si te llegó, los recordatorios ya funcionan.");
    return ok({ prueba: true, id: r.id, canal: r.canal });
  }

  const tienda = porCron ? null : await tiendaDeSesion(req);

  const db = adminClient();
  const { data, error } = await db.rpc("candidatos_recordatorio", { p_tienda: tienda?.id ?? null });
  if (error) throw error;
  const candidatos = (data ?? []) as Candidato[];

  const resumen = {
    candidatos: candidatos.length, enviados: 0, fallidos: 0, omitidos_modo_prueba: 0,
    cobros_enviados: 0, cobros_fallidos: 0,
  };
  for (const c of candidatos) {
    if (!mensajes.puedeRecibir(c.telefono, c.es_demo)) {
      resumen.omitidos_modo_prueba++;
      continue;
    }
    // Reserva el envío; si otro proceso ya lo hizo hoy, se salta.
    const { data: fila, error: eIns } = await db.from("recordatorios").insert({
      tienda_id: c.tienda_id, cliente_id: c.cliente_id, tipo: c.tipo, fecha: c.fecha,
      telefono: c.telefono, saldo_centavos: c.saldo_centavos,
    }).select("id").maybeSingle();
    if (eIns) {
      if (eIns.code === "23505") continue;
      throw eIns;
    }
    // Sin cuenta activa la tienda no puede cobrar: el mensaje recuerda la deuda, sin pedir el pago.
    const { puede } = await cuentaParaCobrar(db, c.tienda_id);
    const cobro = puede ? await cobroAutomatico(db, c, fila!.id) : null;
    if (cobro === undefined) resumen.cobros_fallidos++;
    else if (cobro) resumen.cobros_enviados++;
    try {
      const r = await mensajes.enviarMensaje(c.telefono, mensaje(c, cobro, puede), fila!.id);
      await db.from("recordatorios").update({ estado: "enviado", canal: r.canal, proveedor_id: r.id, actualizado_at: new Date().toISOString() })
        .eq("id", fila!.id);
      resumen.enviados++;
    } catch (e) {
      await db.from("recordatorios").update({
        estado: "fallido", error: String((e as Error).message ?? e).slice(0, 300), actualizado_at: new Date().toISOString(),
      }).eq("id", fila!.id);
      resumen.fallidos++;
    }
  }
  return ok(resumen);
}));

/**
 * Manda el Mensaje de Cobro CoDi del recordatorio, si aplica.
 * null = no aplicaba; undefined = falló (el mensaje sale igual, sin mencionar el cobro).
 */
async function cobroAutomatico(
  db: ReturnType<typeof adminClient>, c: Candidato, recordatorioId: string,
): Promise<CobroRow | null | undefined> {
  if (!c.cobro_automatico || !c.monto_cobro_centavos || c.monto_cobro_centavos < 1) return null;
  // Si ya hay un cobro vigente (lo están pagando en la tienda o desde su link), no se encima.
  const { data: vigente, error } = await db.from("cobros").select("id")
    .eq("cliente_id", c.cliente_id).eq("estado", "pendiente")
    .gt("expira_at", new Date().toISOString()).limit(1);
  if (error) throw error;
  if (vigente?.length) return null;

  const datos = {
    tiendaId: c.tienda_id, tiendaNombre: c.tienda_nombre, clienteId: c.cliente_id,
    monto: c.monto_cobro_centavos, telefono: c.telefono, origen: "tienda" as const,
  };
  let cobro: CobroRow;
  try {
    cobro = await emitirCobro(db, { ...datos, expiracionS: VIGENCIA_AUTOMATICO_S });
  } catch (e1) {
    console.error("cobro automático con 1 h falló; reintento con 10 min", c.cliente_id, e1);
    try {
      cobro = await emitirCobro(db, datos);
    } catch (e2) {
      console.error("cobro automático falló", c.cliente_id, e2);
      await db.from("recordatorios").update({
        error: `Cobro CoDi: ${String((e2 as Error).message ?? e2)}`.slice(0, 300),
      }).eq("id", recordatorioId);
      return undefined;
    }
  }
  await db.from("recordatorios").update({ cobro_id: cobro.id, monto_cobro_centavos: cobro.monto_centavos })
    .eq("id", recordatorioId);
  return cobro;
}
