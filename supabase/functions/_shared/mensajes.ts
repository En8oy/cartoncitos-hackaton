// Mensajes al cliente (código, recordatorios y recibos): WhatsApp por OpenWA y, si no está
// configurado o falla, SMS por httpSMS. Si OpenWA agota la espera puede que sí lo haya
// mandado: es preferible un mensaje repetido a uno que no llega.
import * as sms from "./httpsms.ts";
import * as wa from "./openwa.ts";

export type Canal = "whatsapp" | "sms";

export const configurado = () => wa.configurado() || sms.configurado();
// La lista HTTPSMS_PERMITIDOS y la regla del demo valen para los dos canales.
export const puedeRecibir = sms.puedeRecibir;

export async function enviarMensaje(telefono: string, texto: string, requestId?: string): Promise<{ id: string; canal: Canal }> {
  if (wa.configurado()) {
    try {
      return { ...(await wa.enviarWhatsApp(telefono, texto)), canal: "whatsapp" };
    } catch (e) {
      if (!sms.configurado()) throw e;
      console.error("WhatsApp falló; sale por SMS", (e as Error).message ?? e);
    }
  }
  return { ...(await sms.enviarSms(telefono, texto, requestId)), canal: "sms" };
}
