// cancelar-cobro: tendero con sesión.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid } from "../_shared/validacion.ts";
import { adminClient, cobroAutorizado, cobroPublico, type CobroRow } from "../_shared/supabase.ts";
import * as pey from "../_shared/pey.ts";

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const cobroId = exigirUuid(body.cobro_id, "cobro_id");
  const cobro = await cobroAutorizado(req, cobroId);

  if (cobro.estado === "pagado") throw new ErrorApi(409, "YA_PAGADO", "Este cobro ya se pagó.");

  let actual: CobroRow = cobro;
  if (cobro.estado === "pendiente") {
    if (cobro.pey_id) await pey.cancelarCobro(cobro.pey_id);
    const { data, error } = await adminClient().from("cobros").update({ estado: "expirado" })
      .eq("id", cobro.id).eq("estado", "pendiente").select("*").maybeSingle();
    if (error) throw error;
    if (data) {
      actual = data as CobroRow;
    } else {
      // Cambió mientras tanto (p. ej. se pagó).
      const { data: otra } = await adminClient().from("cobros").select("*").eq("id", cobro.id).single();
      actual = otra as CobroRow;
      if (actual.estado === "pagado") throw new ErrorApi(409, "YA_PAGADO", "Este cobro ya se pagó.");
    }
  }

  return ok({ cobro: cobroPublico(actual), puede_simular: pey.puedeSimular });
}));
