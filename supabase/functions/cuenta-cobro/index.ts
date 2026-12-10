// cuenta-cobro: la cuenta donde la tienda recibe el dinero de sus cobros CoDi.
// Tendero con sesión.
//   { accion: "ver" }                                          -> { activa, en_tramite, con_error, es_demo }
//   { accion: "registrar", clabe, titular, entidad, rfc? }     -> lo mismo, con la nueva en trámite
// La CLABE completa pasa a Pey y no se guarda ni se registra en los logs.
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson } from "../_shared/validacion.ts";
import { adminClient, tiendaDeSesion } from "../_shared/supabase.ts";
import { bancoDe, clabeValida, type CuentaCobro, sincronizar } from "../_shared/cuentas.ts";
import * as pey from "../_shared/pey.ts";

const MAX_POR_DIA = 3;

const publica = (c: CuentaCobro | undefined) =>
  c ? { titular: c.titular, banco: c.banco, ultimos4: c.clabe_ultimos4, estado: c.estado, error: c.error, created_at: c.created_at } : null;

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const { id: tiendaId } = await tiendaDeSesion(req);
  const db = adminClient();
  const { data: t, error: eT } = await db.from("tiendas").select("es_demo").eq("id", tiendaId).single();
  if (eT) throw eT;

  if (body.accion === "registrar") {
    if (t.es_demo) throw new ErrorApi(403, "NO_DISPONIBLE", "La tienda demo usa la cuenta de pruebas. Registra tu propia tienda para agregar tu cuenta.");
    const clabe = typeof body.clabe === "string" ? body.clabe.replace(/\D/g, "") : "";
    const titular = typeof body.titular === "string" ? body.titular.trim().replace(/\s+/g, " ") : "";
    const entidad = body.entidad === "BUSINESS" ? "BUSINESS" : "PERSON";
    const rfc = typeof body.rfc === "string" ? body.rfc.trim().toUpperCase() : "";
    if (!clabeValida(clabe)) throw new ErrorApi(400, "CLABE_INVALIDA", "La CLABE no es correcta. Revisa los 18 dígitos.");
    if (!titular || titular.length > 255) throw new ErrorApi(400, "ENTRADA_INVALIDA", "Escribe el nombre del titular como aparece en el banco.");
    if (rfc && !(entidad === "BUSINESS" ? /^[A-ZÑ&]{3}[0-9]{6}[A-Z0-9]{3}$/ : /^[A-ZÑ&]{4}[0-9]{6}[A-Z0-9]{3}$/).test(rfc)) {
      throw new ErrorApi(400, "ENTRADA_INVALIDA", "El RFC no parece correcto. Es opcional: puedes dejarlo vacío.");
    }
    const { count, error: eC } = await db.from("cuentas_cobro").select("id", { count: "exact", head: true })
      .eq("tienda_id", tiendaId).gte("created_at", new Date(Date.now() - 864e5).toISOString());
    if (eC) throw eC;
    if ((count ?? 0) >= MAX_POR_DIA) throw new ErrorApi(429, "DEMASIADOS_INTENTOS", "Ya registraste varias cuentas hoy. Intenta mañana.");

    // Reserva el trámite antes de llamar a Pey: dos clics no registran dos cuentas.
    const { data: fila, error: eI } = await db.from("cuentas_cobro").insert({
      tienda_id: tiendaId, titular, entidad, clabe_ultimos4: clabe.slice(-4), banco: bancoDe(clabe),
    }).select("id").single();
    if (eI) {
      if (eI.code === "23505") throw new ErrorApi(409, "EN_TRAMITE", "Ya tienes una cuenta en revisión. Espera a que termine.");
      throw eI;
    }
    let r: pey.CuentaPey;
    try {
      r = await pey.registrarCuenta({ clabe, titular, entidad, rfc: rfc || undefined, alias: `Cartoncitos ${tiendaId.slice(0, 8)}` });
    } catch (e) {
      await db.from("cuentas_cobro").delete().eq("id", fila.id);
      throw e;
    }
    const { error: eU } = await db.from("cuentas_cobro")
      .update({ pey_id: r.pey_id, estado: r.estado, error: r.error, actualizado_at: new Date().toISOString() }).eq("id", fila.id);
    if (eU) throw eU;
  } else if (body.accion !== "ver") {
    throw new ErrorApi(400, "ENTRADA_INVALIDA", "Acción no válida.");
  }

  const { data, error } = await db.from("cuentas_cobro").select("*").eq("tienda_id", tiendaId).order("created_at", { ascending: false });
  if (error) throw error;
  const cuentas: CuentaCobro[] = [];
  for (const c of (data ?? []) as CuentaCobro[]) {
    // Si Pey no contesta, se muestra el último estado conocido.
    cuentas.push(body.accion === "ver" ? await sincronizar(db, c).catch((e) => (console.error("cuenta-cobro", e), c)) : c);
  }
  return ok({
    es_demo: t.es_demo,
    activa: publica(cuentas.find((c) => c.estado === "activa")),
    en_tramite: publica(cuentas.find((c) => c.estado === "pendiente" || c.estado === "procesando")),
    con_error: cuentas[0]?.estado === "error" ? publica(cuentas[0]) : null,
  });
}));
