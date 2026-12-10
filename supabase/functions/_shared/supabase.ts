import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ErrorApi } from "./respuestas.ts";
import { esToken } from "./validacion.ts";

let admin: SupabaseClient | null = null;

/** Cliente con service role: ignora RLS. Solo para Edge Functions. */
export function adminClient(): SupabaseClient {
  if (!admin) {
    admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return admin;
}

/** Usuario de la sesión (JWT del tendero) o null. */
export async function usuarioDeSesion(req: Request): Promise<{ id: string } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  const jwt = auth.replace(/^Bearer\s+/i, "").trim();
  if (!jwt || jwt.split(".").length !== 3) return null;
  const { data, error } = await adminClient().auth.getUser(jwt);
  if (error || !data?.user) return null;
  return { id: data.user.id };
}

/** Tienda del tendero con sesión; 401 si no hay sesión o tienda. */
export async function tiendaDeSesion(req: Request): Promise<{ id: string; nombre: string }> {
  const usuario = await usuarioDeSesion(req);
  if (!usuario) throw new ErrorApi(401, "NO_AUTORIZADO", "Inicia sesión para continuar.");
  const { data, error } = await adminClient()
    .from("tiendas").select("id, nombre").eq("user_id", usuario.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErrorApi(401, "NO_AUTORIZADO", "Tu usuario no tiene tienda.");
  return data;
}

export interface ClienteRow {
  id: string;
  tienda_id: string;
  nombre: string;
  activo: boolean;
  token_publico: string;
}

/** Cliente activo por token público; 404 si no sirve. */
export async function clientePorToken(token: unknown): Promise<ClienteRow> {
  if (!esToken(token)) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");
  const { data, error } = await adminClient()
    .from("clientes").select("id, tienda_id, nombre, activo, token_publico")
    .eq("token_publico", token).eq("activo", true).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErrorApi(404, "NO_ENCONTRADO", "Este link ya no es válido.");
  return data as ClienteRow;
}

export interface CobroRow {
  id: string;
  folio: number | null;
  tienda_id: string;
  cliente_id: string;
  monto_centavos: number;
  monto_pagado_centavos: number | null;
  estado: "pendiente" | "pagado" | "expirado";
  pey_id: string | null;
  qr_contenido: string | null;
  qr_imagen_url: string | null;
  link: string | null;
  origen: "tienda" | "cliente";
  created_at: string;
  expira_at: string | null;
  pagado_at: string | null;
}

/** Objeto cobro del contrato. */
export function cobroPublico(c: CobroRow) {
  return {
    id: c.id,
    folio: c.folio ?? null,
    monto_centavos: c.monto_centavos,
    estado: c.estado,
    origen: c.origen,
    qr_contenido: c.qr_contenido,
    qr_imagen_url: c.qr_imagen_url,
    link: c.link,
    expira_at: c.expira_at,
    created_at: c.created_at,
  };
}

/**
 * Carga un cobro validando acceso: con token, debe ser del cliente del token;
 * sin token, de la tienda del tendero con sesión.
 */
export async function cobroAutorizado(req: Request, cobroId: string, token?: unknown): Promise<CobroRow> {
  const { data, error } = await adminClient().from("cobros").select("*").eq("id", cobroId).maybeSingle();
  if (error) throw error;
  if (token !== undefined && token !== null) {
    const cliente = await clientePorToken(token);
    if (!data || data.cliente_id !== cliente.id) {
      throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos ese cobro.");
    }
  } else {
    const tienda = await tiendaDeSesion(req);
    if (!data || data.tienda_id !== tienda.id) {
      throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos ese cobro.");
    }
  }
  return data as CobroRow;
}

/** registrar_pago + broadcast si quedó aplicado. */
export async function aplicarPago(
  peyId: string, montoPagado: number | null, payload: unknown, transaccion: string | null = null,
) {
  const { data, error } = await adminClient().rpc("registrar_pago", {
    p_pey_id: peyId,
    p_monto_pagado: montoPagado,
    p_payload: payload ?? {},
    p_transaccion: transaccion,
  });
  if (error) throw error;
  const r = data as {
    estado: string; token_publico: string | null; cobro_id?: string; cliente_id?: string; movimiento_id?: string | null;
  };
  if (r.estado === "aplicado" && r.token_publico) {
    await emitirActualizado(r.token_publico, r.cobro_id ?? null);
    if (r.cliente_id) {
      const { actualizarPase } = await import("./wallet.ts");
      await actualizarPase(r.cliente_id);
    }
  }
  // Recibo por WhatsApp o SMS (no lanza: el pago ya quedó registrado).
  if (r.estado === "aplicado" && r.movimiento_id) {
    const { enviarRecibo } = await import("./recibos.ts");
    await enviarRecibo(r.movimiento_id);
  }
  return r;
}

/** Broadcast { event: 'actualizado', payload: { cobro_id } } al canal cliente:<token>. */
export async function emitirActualizado(token: string, cobroId: string | null): Promise<void> {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        messages: [{
          topic: `cliente:${token}`,
          event: "actualizado",
          payload: { cobro_id: cobroId },
          private: false,
        }],
      }),
    });
    if (!res.ok) console.error("broadcast falló", res.status, await res.text());
  } catch (e) {
    // El respaldo del front (consulta cada 5 s) cubre un broadcast perdido.
    console.error("broadcast falló", e);
  }
}
