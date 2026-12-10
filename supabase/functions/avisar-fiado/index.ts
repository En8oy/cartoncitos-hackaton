// avisar-fiado: le avisa al cliente por WhatsApp o SMS del fiado que le acaban de anotar.
// Tendero con sesión. { movimiento_id } -> { enviado }
// Solo clientes con teléfono confirmado que aceptan mensajes; uno por fiado.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid } from "../_shared/validacion.ts";
import { adminClient, tiendaDeSesion } from "../_shared/supabase.ts";
import { enviarAvisoFiado } from "../_shared/recibos.ts";

// Solo fiados recientes: avisar de uno viejo confundiría al cliente.
const RECIENTE_MS = 10 * 60 * 1000;

Deno.serve(manejar(async (req) => {
  const tienda = await tiendaDeSesion(req);
  const body = await leerJson(req);
  const movimientoId = exigirUuid(body.movimiento_id, "movimiento_id");
  const { data: m, error } = await adminClient().from("movimientos")
    .select("id, created_at, clientes!inner(tienda_id)")
    .eq("id", movimientoId).eq("tipo", "fiado").eq("clientes.tienda_id", tienda.id).maybeSingle();
  if (error) throw error;
  if (!m) throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos ese fiado.");
  if (Date.now() - new Date(m.created_at).getTime() > RECIENTE_MS) return ok({ enviado: false });
  return ok({ enviado: await enviarAvisoFiado(movimientoId) });
}));
