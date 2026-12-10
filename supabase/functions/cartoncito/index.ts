// cartoncito: datos de la página pública /c/:token.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, esToken, exigirUuid } from "../_shared/validacion.ts";
import { adminClient, cobroPublico, type CobroRow } from "../_shared/supabase.ts";
import * as pey from "../_shared/pey.ts";
import { cuentaParaCobrar } from "../_shared/cuentas.ts";

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  if (!esToken(body.token)) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");
  const cobroId = body.cobro_id !== undefined && body.cobro_id !== null
    ? exigirUuid(body.cobro_id, "cobro_id")
    : null;

  const db = adminClient();
  const { data, error } = await db.rpc("cartoncito_publico", { p_token: body.token });
  if (error) throw error;
  if (!data) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");

  const respuesta: Record<string, unknown> = { ...(data as Record<string, unknown>), puede_simular: pey.puedeSimular };

  const { data: c } = await db.from("clientes")
    .select("id, tienda_id, confirmado_cliente_at, whatsapp_retirado_at")
    .eq("token_publico", body.token).eq("activo", true).single();
  respuesta.consentimiento = {
    confirmado: !!c?.confirmado_cliente_at,
    recordatorios: !c?.whatsapp_retirado_at,
  };

  // Sin cuenta activa, la tienda no puede recibir pagos: la página no ofrece abonar.
  respuesta.pagos_activos = (await cuentaParaCobrar(db, c!.tienda_id)).puede;

  // Cobro pendiente y vigente, completo (QR, folio, vencimiento) para que el cliente
  // lo pueda pagar desde su página aunque lo haya generado la tienda.
  const { data: pend } = await db.from("cobros").select("*")
    .eq("cliente_id", c!.id).eq("estado", "pendiente")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const vigente = pend && (!pend.expira_at || new Date(pend.expira_at).getTime() > Date.now());
  respuesta.cobro_en_curso = vigente ? cobroPublico(pend as CobroRow) : null;

  if (cobroId) {
    const { data: cliente } = await db.from("clientes").select("id")
      .eq("token_publico", body.token).eq("activo", true).single();
    const { data: cobro, error: eCobro } = await db.from("cobros").select("*")
      .eq("id", cobroId).eq("cliente_id", cliente!.id).maybeSingle();
    if (eCobro) throw eCobro;
    if (!cobro) throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos ese cobro.");
    respuesta.cobro = cobroPublico(cobro as CobroRow);
  }

  return ok(respuesta);
}));
