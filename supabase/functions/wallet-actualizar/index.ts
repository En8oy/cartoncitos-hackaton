// wallet-actualizar: el tendero pide refrescar el pase tras un fiado, ajuste o cambio de nivel.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid } from "../_shared/validacion.ts";
import { adminClient, tiendaDeSesion } from "../_shared/supabase.ts";
import { actualizarPase } from "../_shared/wallet.ts";

Deno.serve(manejar(async (req) => {
  const tienda = await tiendaDeSesion(req);
  const body = await leerJson(req);
  const clienteId = exigirUuid(body.cliente_id, "cliente_id");
  const { data } = await adminClient().from("clientes").select("id").eq("id", clienteId).eq("tienda_id", tienda.id).maybeSingle();
  if (!data) throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos a ese cliente.");
  await actualizarPase(clienteId);
  return ok({ ok: true });
}));
