// webhook-httpsms: estado de los SMS (enviado, entregado, fallido) de recordatorios y recibos,
// y bajas por respuesta "BAJA".
// httpSMS firma cada llamada con un JWT HS256 en Authorization (HTTPSMS_WEBHOOK_KEY).
// Responde 200 incluso a eventos que no usamos; un 5XX hace que httpSMS reintente.
import { ok } from "../_shared/respuestas.ts";
import { adminClient } from "../_shared/supabase.ts";
import * as sms from "../_shared/httpsms.ts";

const PALABRAS_BAJA = new Set(["BAJA", "ALTO", "STOP", "CANCELAR"]);
// Bitácoras con estado de entrega por proveedor_id.
const TABLAS = ["recordatorios", "recibos"] as const;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  if (!(await sms.webhookValido(req))) return new Response("Firma inválida", { status: 401 });

  const evento = await req.json().catch(() => null);
  const tipo: string = evento?.type ?? req.headers.get("X-Event-Type") ?? "";
  const d = evento?.data ?? {};
  const db = adminClient();
  const ahora = new Date().toISOString();

  try {
    if (tipo === "message.phone.delivered" && d.id) {
      for (const tabla of TABLAS) {
        await db.from(tabla).update({ estado: "entregado", actualizado_at: ahora }).eq("proveedor_id", d.id);
      }
    } else if (tipo === "message.phone.sent" && d.id) {
      for (const tabla of TABLAS) {
        await db.from(tabla).update({ estado: "enviado", actualizado_at: ahora })
          .eq("proveedor_id", d.id).eq("estado", "pendiente");
      }
    } else if ((tipo === "message.send.failed" || tipo === "message.send.expired") && d.id) {
      for (const tabla of TABLAS) {
        await db.from(tabla).update({
          estado: "fallido",
          error: String(d.error_message ?? (tipo === "message.send.expired" ? "EXPIRADO" : "FALLO")).slice(0, 300),
          actualizado_at: ahora,
        }).eq("proveedor_id", d.id);
      }
    } else if (tipo === "message.phone.received" && d.contact) {
      const palabra = String(d.content ?? "").trim().toUpperCase().replace(/[^A-Z]/g, "");
      if (PALABRAS_BAJA.has(palabra)) {
        const { data: n } = await db.rpc("baja_recordatorios_por_telefono", { p_telefono: d.contact });
        if ((n ?? 0) > 0 && sms.puedeRecibir(d.contact)) {
          await sms.enviarSms(d.contact, "Listo, ya no te mandaremos recordatorios. Tu saldo sigue en tu link.")
            .catch((e) => console.error("confirmación de baja", e));
        }
      }
    }
  } catch (e) {
    console.error("webhook-httpsms", tipo, e);
    return new Response("Error", { status: 500 });
  }
  return ok({ recibido: true });
});
