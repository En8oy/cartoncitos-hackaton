// recordatorios-diarios: envoltura de recordatorios_diarios() para pruebas manuales.
// Solo con la llave service role.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { adminClient } from "../_shared/supabase.ts";

Deno.serve(manejar(async (req) => {
  const llave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const auth = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const apikey = req.headers.get("apikey") ?? "";
  if (!llave || (auth !== llave && apikey !== llave)) {
    throw new ErrorApi(401, "NO_AUTORIZADO", "Solo con la llave de servicio.");
  }
  const { data, error } = await adminClient().rpc("recordatorios_diarios");
  if (error) throw error;
  return ok(data);
}));
