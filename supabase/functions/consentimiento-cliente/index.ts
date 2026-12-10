// consentimiento-cliente: el cliente, desde su link, confirma que acepta ver su
// saldo y recibir recordatorios, o deja de recibirlos (y puede volver a activarlos).
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson } from "../_shared/validacion.ts";
import { adminClient, clientePorToken } from "../_shared/supabase.ts";

const ACCIONES = ["confirmar", "retirar", "reactivar"] as const;
type Accion = typeof ACCIONES[number];

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const cliente = await clientePorToken(body.token);
  const accion = body.accion as Accion;
  if (!ACCIONES.includes(accion)) {
    throw new ErrorApi(400, "ENTRADA_INVALIDA", "Acción no válida.");
  }

  const ahora = new Date().toISOString();
  const cambios: Record<string, string | null> =
    accion === "confirmar" ? { confirmado_cliente_at: ahora, whatsapp_retirado_at: null }
    : accion === "retirar" ? { confirmado_cliente_at: ahora, whatsapp_retirado_at: ahora }
    : { whatsapp_retirado_at: null };

  const { data, error } = await adminClient().from("clientes").update(cambios)
    .eq("id", cliente.id).select("confirmado_cliente_at, whatsapp_retirado_at").single();
  if (error) throw error;

  return ok({
    consentimiento: { confirmado: !!data.confirmado_cliente_at, recordatorios: !data.whatsapp_retirado_at },
  });
}));
