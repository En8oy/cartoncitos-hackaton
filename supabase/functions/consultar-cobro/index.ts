// consultar-cobro: respaldo del webhook. Tendero con sesión o cliente con token.
// En producción pregunta a Pey por los pagos del cobro y registra los que falten.
import { manejar, ok } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid } from "../_shared/validacion.ts";
import { adminClient, cobroAutorizado, cobroPublico, aplicarPago, type CobroRow } from "../_shared/supabase.ts";
import * as pey from "../_shared/pey.ts";

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const cobroId = exigirUuid(body.cobro_id, "cobro_id");
  let cobro = await cobroAutorizado(req, cobroId, body.token);

  if (pey.modo !== "simulado" && cobro.estado === "pendiente" && cobro.pey_id) {
    const pagos = await pey.consultarPagos(cobro.pey_id);
    for (const p of pagos) {
      await aplicarPago(cobro.pey_id, p.monto_centavos, { tipo: "consulta", transaccion: p.transaccion }, p.transaccion);
    }
    if (!pagos.length && cobro.expira_at && new Date(cobro.expira_at).getTime() < Date.now()) {
      await adminClient().from("cobros").update({ estado: "expirado" }).eq("id", cobro.id).eq("estado", "pendiente");
    }
    const { data, error } = await adminClient().from("cobros").select("*").eq("id", cobro.id).single();
    if (error) throw error;
    cobro = data as CobroRow;
  }

  return ok({ cobro: cobroPublico(cobro), puede_simular: pey.puedeSimular });
}));
