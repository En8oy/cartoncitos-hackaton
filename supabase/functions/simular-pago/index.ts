// simular-pago: tendero con sesión o cliente con token. Solo en modo simulado (desarrollo).
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid } from "../_shared/validacion.ts";
import { cobroAutorizado, aplicarPago } from "../_shared/supabase.ts";
import * as pey from "../_shared/pey.ts";

Deno.serve(manejar(async (req) => {
  if (!pey.puedeSimular) {
    throw new ErrorApi(403, "NO_DISPONIBLE", "Simular pago no está disponible.");
  }
  const body = await leerJson(req);
  const cobroId = exigirUuid(body.cobro_id, "cobro_id");
  const cobro = await cobroAutorizado(req, cobroId, body.token);
  if (!cobro.pey_id) throw new ErrorApi(409, "ENTRADA_INVALIDA", "Este cobro no tiene referencia de Pey.");

  // Solo en modo simulado (desarrollo): aplica el pago directo.
  await aplicarPago(cobro.pey_id, cobro.monto_centavos, {
    tipo: "simulado",
    pey_id: cobro.pey_id,
    monto_pagado_centavos: cobro.monto_centavos,
  });
  return ok({ ok: true });
}));
