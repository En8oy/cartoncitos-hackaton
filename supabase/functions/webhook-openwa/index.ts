// webhook-openwa: estado de los WhatsApp (enviado, entregado, fallido) de recordatorios y
// recibos, y bajas por respuesta "BAJA". Firmado con OPENWA_WEBHOOK_SECRET.
// Eventos: message.ack, message.failed, message.received. A lo demás responde 200.
import { ok } from "../_shared/respuestas.ts";
import { adminClient } from "../_shared/supabase.ts";
import * as wa from "../_shared/openwa.ts";
import { puedeRecibir } from "../_shared/mensajes.ts";

const PALABRAS_BAJA = new Set(["BAJA", "ALTO", "STOP", "CANCELAR"]);
const TABLAS = ["recordatorios", "recibos"] as const;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  const crudo = await req.text();
  if (!(await wa.webhookValido(crudo, req.headers.get("X-OpenWA-Signature")))) {
    return new Response("Firma inválida", { status: 401 });
  }
  let evento;
  try {
    evento = JSON.parse(crudo);
  } catch {
    return new Response("JSON inválido", { status: 400 });
  }
  const sesion = Deno.env.get("OPENWA_SESSION");
  if (evento?.sessionId && sesion && evento.sessionId !== sesion) return ok({ recibido: true });
  const d = evento?.data ?? {};

  try {
    if (evento?.event === "message.ack" || evento?.event === "message.failed") {
      const estado = evento.event === "message.failed" || d.status === "failed"
        ? "fallido"
        : d.status === "delivered" || d.status === "read" ? "entregado" : null;
      // Según el motor, el id que devolvió el envío llega en messageId o en id.
      const ids = [...new Set([d.messageId, d.id].filter((x): x is string => typeof x === "string" && !!x))];
      if (estado && ids.length && !(await marcar(ids, estado))) {
        // El aviso puede ganarle a que se guarde proveedor_id: un segundo intento.
        await new Promise((r) => setTimeout(r, 2500));
        await marcar(ids, estado);
      }
    } else if (evento?.event === "message.received" && !d.fromMe && !d.isGroup) {
      const palabra = String(d.body ?? "").trim().toUpperCase().replace(/[^A-Z]/g, "");
      const telefono = wa.telefonoDeChat(d.senderPhone) ?? wa.telefonoDeChat(d.from) ?? wa.telefonoDeChat(d.chatId);
      if (PALABRAS_BAJA.has(palabra)) {
        if (!telefono) {
          console.error("BAJA sin teléfono: activa RESOLVE_LID_TO_PHONE=true en OpenWA");
        } else {
          const { data: n, error } = await adminClient().rpc("baja_recordatorios_por_telefono", { p_telefono: telefono });
          if (error) throw error;
          if ((n ?? 0) > 0 && puedeRecibir(telefono)) {
            await wa.enviarWhatsApp(telefono, "Listo, ya no te mandaremos recordatorios. Tu saldo sigue en tu link.")
              .catch((e) => console.error("confirmación de baja", e));
          }
        }
      }
    }
  } catch (e) {
    console.error("webhook-openwa", evento?.event, e);
    return new Response("Error", { status: 500 });
  }
  return ok({ recibido: true });
});

/** Actualiza el estado por proveedor_id. Devuelve si encontró el mensaje. */
async function marcar(ids: string[], estado: "entregado" | "fallido"): Promise<boolean> {
  let hallado = false;
  for (const tabla of TABLAS) {
    const { data, error } = await adminClient().from(tabla).update({
      estado, error: estado === "fallido" ? "WhatsApp no pudo entregarlo" : null, actualizado_at: new Date().toISOString(),
    }).in("proveedor_id", ids).select("id");
    if (error) throw error;
    if (data?.length) hallado = true;
  }
  return hallado;
}
