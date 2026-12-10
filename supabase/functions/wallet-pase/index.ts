// wallet-pase: link "Agregar a Google Wallet" para el cliente del token (público).
import { manejar, ok } from "../_shared/respuestas.ts";
import { leerJson } from "../_shared/validacion.ts";
import { clientePorToken } from "../_shared/supabase.ts";
import { linkGuardar, walletConfigurado } from "../_shared/wallet.ts";

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const cliente = await clientePorToken(body.token);
  if (body.solo_estado === true) return ok({ disponible: walletConfigurado() });
  return ok({ link: await linkGuardar(cliente.token_publico) });
}));
