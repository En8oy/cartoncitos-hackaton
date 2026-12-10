// webhook-pey: avisos de pago de Pey.
import { corsHeaders } from "../_shared/cors.ts";
import { ok, error, ErrorApi } from "../_shared/respuestas.ts";
import { adminClient, aplicarPago } from "../_shared/supabase.ts";
import * as pey from "../_shared/pey.ts";
import { type CuentaCobro, sincronizar } from "../_shared/cuentas.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return error(405, "ENTRADA_INVALIDA", "Método no permitido.");
  try {
    const aviso = await pey.verificarWebhook(req);
    if (!aviso) return error(401, "NO_AUTORIZADO", "Firma inválida.");
    if (aviso.tipo === "bank.account.updated") {
      // Solo avisa que algo cambió: el estado se pregunta a Pey, cuenta por cuenta en trámite.
      const db = adminClient();
      const { data, error: eC } = await db.from("cuentas_cobro").select("*").in("estado", ["pendiente", "procesando"]);
      if (eC) throw eC;
      for (const c of (data ?? []) as CuentaCobro[]) await sincronizar(db, c);
      return ok({ ok: true, estado: "cuenta" });
    }
    if (!aviso.pey_id) {
      // Evento válido que no es un abono (link de pago, cuenta bancaria…).
      console.log("Aviso de Pey ignorado:", aviso.tipo);
      return ok({ ok: true, estado: "ignorado" });
    }
    // 200 aunque sea repetido o de un pey_id desconocido (queda en eventos_pey).
    const r = await aplicarPago(aviso.pey_id, aviso.monto_pagado_centavos, {
      ...(aviso.payload as Record<string, unknown>),
      tipo: aviso.tipo,
    }, aviso.transaccion);
    return ok({ ok: true, estado: r.estado });
  } catch (e) {
    if (e instanceof ErrorApi) return error(e.status, e.codigo, e.message);
    console.error(e);
    // 500 para que Pey reintente.
    return error(500, "ERROR_INTERNO", "No se pudo procesar el aviso.");
  }
});
