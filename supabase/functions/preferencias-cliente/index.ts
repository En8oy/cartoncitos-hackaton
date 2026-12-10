// preferencias-cliente: el cliente elige su frecuencia de pago.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, esToken } from "../_shared/validacion.ts";
import { adminClient } from "../_shared/supabase.ts";

const FRECUENCIAS = ["semanal", "quincenal", "mensual"];

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  if (typeof body.frecuencia_pago !== "string" || !FRECUENCIAS.includes(body.frecuencia_pago)) {
    throw new ErrorApi(400, "ENTRADA_INVALIDA", "Elige semanal, quincenal o mensual.");
  }
  if (!esToken(body.token)) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");

  const { data, error } = await adminClient().rpc("guardar_frecuencia", {
    p_token: body.token,
    p_frecuencia: body.frecuencia_pago,
  });
  if (error) throw error;
  if (!data) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");
  return ok(data);
}));
