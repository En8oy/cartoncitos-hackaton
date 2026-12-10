// crear-cobro: tendero con sesión ({cliente_id}) o cliente con token ({token}).
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid, exigirEntero, pesos } from "../_shared/validacion.ts";
import {
  adminClient, tiendaDeSesion, clientePorToken, cobroPublico, type CobroRow,
} from "../_shared/supabase.ts";
import * as pey from "../_shared/pey.ts";
import { emitirCobro, revisarTope } from "../_shared/cobros.ts";

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const db = adminClient();
  const monto = exigirEntero(body.monto_centavos, "monto_centavos");
  // canal: "qr" (por omisión) o "celular" (Mensaje de Cobro al celular del cliente).
  const canal = body.canal === "celular" ? "celular" : "qr";

  let clienteId: string;
  let tiendaId: string;
  let origen: "tienda" | "cliente";

  if (body.token !== undefined && body.token !== null) {
    const cliente = await clientePorToken(body.token);
    clienteId = cliente.id;
    tiendaId = cliente.tienda_id;
    origen = "cliente";
  } else {
    const id = exigirUuid(body.cliente_id, "cliente_id");
    const tienda = await tiendaDeSesion(req);
    const { data, error } = await db.from("clientes").select("id, tienda_id")
      .eq("id", id).eq("tienda_id", tienda.id).maybeSingle();
    if (error) throw error;
    if (!data) throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos a ese cliente.");
    clienteId = data.id;
    tiendaId = data.tienda_id;
    origen = "tienda";
  }

  if (monto < 1) throw new ErrorApi(400, "MONTO_INVALIDO", "El monto mínimo es $0.01.");

  const { data: saldo, error: eSaldo } = await db.rpc("saldo_cliente", { p_cliente_id: clienteId });
  if (eSaldo) throw eSaldo;
  if ((saldo as number) <= 0) throw new ErrorApi(400, "SIN_SALDO", "No hay saldo por cobrar.");
  if (monto > (saldo as number)) {
    throw new ErrorApi(400, "SIN_SALDO", `El monto pasa el saldo de ${pesos(saldo as number)}.`);
  }

  revisarTope(monto);

  // Pendientes actuales del cliente.
  const { data: pendientes, error: ePend } = await db.from("cobros").select("*")
    .eq("cliente_id", clienteId).eq("estado", "pendiente");
  if (ePend) throw ePend;

  if (origen === "cliente") {
    const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: eCount } = await db.from("cobros").select("id", { count: "exact", head: true })
      .eq("cliente_id", clienteId).eq("origen", "cliente").gte("created_at", haceUnaHora);
    if (eCount) throw eCount;
    if ((count ?? 0) >= 5) {
      throw new ErrorApi(429, "DEMASIADOS_COBROS", "Ya generaste muchos cobros. Intenta más tarde.");
    }
    const hace10 = Date.now() - 10 * 60 * 1000;
    const enCurso = (pendientes as CobroRow[]).some(
      (c) => c.origen === "tienda" && new Date(c.created_at).getTime() > hace10,
    );
    if (enCurso) {
      throw new ErrorApi(409, "COBRO_EN_CURSO", "La tienda ya te está cobrando. Paga ese cobro o espera unos minutos.");
    }
  }

  const { data: tienda } = await db.from("tiendas").select("nombre").eq("id", tiendaId).single();
  let telefono: string | null = null;
  if (canal === "celular") {
    const { data: c } = await db.from("clientes").select("telefono").eq("id", clienteId).single();
    telefono = c?.telefono ?? null;
    if (!telefono) throw new ErrorApi(400, "ENTRADA_INVALIDA", "El cliente no tiene teléfono registrado.");
  }
  const cobro = await emitirCobro(db, {
    tiendaId, tiendaNombre: tienda?.nombre ?? "Tienda", clienteId, monto, telefono, origen,
  });

  return ok({ cobro: cobroPublico(cobro), puede_simular: pey.puedeSimular });
}));
