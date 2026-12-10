// verificar-telefono: confirma por WhatsApp o SMS que el teléfono del cliente es suyo.
// Tendero con sesión.
//   { cliente_id, accion: "enviar" }                  -> mensaje de bienvenida con código de 6 dígitos
//   { cliente_id, accion: "confirmar", codigo: "…" }  -> marca clientes.telefono_verificado_at
//                                                        y le manda el link de su cartoncito
// Código: vence en 10 min, máximo 5 intentos; 1 envío por minuto y 5 por hora por cliente.
// Solo se guarda el hash del código (SHA-256 con el id del cliente).
import { manejar, ok, ErrorApi } from "../_shared/respuestas.ts";
import { leerJson, exigirUuid } from "../_shared/validacion.ts";
import { adminClient, tiendaDeSesion } from "../_shared/supabase.ts";
import * as mensajes from "../_shared/mensajes.ts";
import { cuentaParaCobrar } from "../_shared/cuentas.ts";

const VIGENCIA_MS = 10 * 60 * 1000;
const MAX_INTENTOS = 5;

async function hash(clienteId: string, codigo: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${clienteId}:${codigo}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function codigoNuevo(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

function igualSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(manejar(async (req) => {
  const body = await leerJson(req);
  const clienteId = exigirUuid(body.cliente_id, "cliente_id");
  const tienda = await tiendaDeSesion(req);
  const db = adminClient();

  const { data: cliente, error: eCli } = await db.from("clientes")
    .select("id, nombre, telefono, telefono_verificado_at, tiendas(nombre, es_demo)")
    .eq("id", clienteId).eq("tienda_id", tienda.id).maybeSingle();
  if (eCli) throw eCli;
  if (!cliente) throw new ErrorApi(404, "NO_ENCONTRADO", "No encontramos a ese cliente.");
  if (cliente.telefono_verificado_at) {
    return ok({ verificado: true, telefono_verificado_at: cliente.telefono_verificado_at });
  }
  const t = cliente.tiendas as unknown as { nombre: string; es_demo: boolean } | null;

  if (body.accion === "enviar") {
    if (!mensajes.configurado()) {
      throw new ErrorApi(501, "SMS_PENDIENTE", "Los mensajes todavía no están configurados.");
    }
    if (!mensajes.puedeRecibir(cliente.telefono, t?.es_demo ?? false)) {
      throw new ErrorApi(403, "MODO_PRUEBA", "En modo de prueba solo se mandan mensajes a los números autorizados.");
    }
    const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recientes, error: eRec } = await db.from("verificaciones_telefono")
      .select("created_at").eq("cliente_id", clienteId).gte("created_at", haceUnaHora)
      .order("created_at", { ascending: false });
    if (eRec) throw eRec;
    if (recientes?.length && Date.now() - new Date(recientes[0].created_at).getTime() < 60_000) {
      throw new ErrorApi(429, "ESPERA", "Espera un minuto antes de pedir otro código.");
    }
    if ((recientes?.length ?? 0) >= 5) {
      throw new ErrorApi(429, "DEMASIADOS_CODIGOS", "Ya se mandaron muchos códigos. Intenta en una hora.");
    }

    const codigo = codigoNuevo();
    const expira_at = new Date(Date.now() + VIGENCIA_MS).toISOString();
    // Un código vigente a la vez.
    await db.from("verificaciones_telefono").update({ usado_at: new Date().toISOString() })
      .eq("cliente_id", clienteId).is("usado_at", null);
    const { data: fila, error: eIns } = await db.from("verificaciones_telefono").insert({
      cliente_id: clienteId, telefono: cliente.telefono, codigo_hash: await hash(clienteId, codigo), expira_at,
    }).select("id").single();
    if (eIns) throw eIns;

    const nombre = cliente.nombre.trim().split(/\s+/)[0];
    const texto = `${t?.nombre ?? "Tu tienda"}: Hola ${nombre}, bienvenido a Cartoncitos. ` +
      `Tu código es ${codigo}. Díctaselo a la tienda para confirmar tu número; aquí te llegarán tus ` +
      `recordatorios y cobros CoDi. Vence en 10 min.`;
    let canal: mensajes.Canal;
    try {
      const r = await mensajes.enviarMensaje(cliente.telefono, texto);
      canal = r.canal;
      await db.from("verificaciones_telefono").update({ proveedor_id: r.id, canal }).eq("id", fila.id);
    } catch (e) {
      await db.from("verificaciones_telefono").delete().eq("id", fila.id);
      console.error("no se pudo mandar el código", e);
      throw new ErrorApi(502, "SMS_FALLO", "No se pudo mandar el código, intenta de nuevo.");
    }
    return ok({ enviado: true, expira_at, canal });
  }

  if (body.accion === "confirmar") {
    const codigo = typeof body.codigo === "string" ? body.codigo.replace(/\D/g, "") : "";
    if (codigo.length !== 6) throw new ErrorApi(400, "ENTRADA_INVALIDA", "El código tiene 6 dígitos.");
    const { data: v, error: eV } = await db.from("verificaciones_telefono")
      .select("id, telefono, codigo_hash, intentos, expira_at")
      .eq("cliente_id", clienteId).is("usado_at", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (eV) throw eV;
    if (!v || new Date(v.expira_at).getTime() < Date.now() || v.telefono !== cliente.telefono) {
      throw new ErrorApi(400, "CODIGO_VENCIDO", "El código ya venció. Pide uno nuevo.");
    }
    if (v.intentos >= MAX_INTENTOS) {
      throw new ErrorApi(429, "DEMASIADOS_INTENTOS", "Demasiados intentos. Pide un código nuevo.");
    }
    if (!igualSeguro(v.codigo_hash, await hash(clienteId, codigo))) {
      const intentos = v.intentos + 1;
      await db.from("verificaciones_telefono").update({ intentos }).eq("id", v.id);
      const quedan = MAX_INTENTOS - intentos;
      throw new ErrorApi(400, "CODIGO_INCORRECTO",
        quedan > 0 ? `Código incorrecto. Te quedan ${quedan} intentos.` : "Código incorrecto. Pide un código nuevo.");
    }
    const ahora = new Date().toISOString();
    await db.from("verificaciones_telefono").update({ usado_at: ahora }).eq("id", v.id);
    const { error: eUpd } = await db.from("clientes").update({ telefono_verificado_at: ahora })
      .eq("id", clienteId).eq("telefono", v.telefono);
    if (eUpd) throw eUpd;
    const cartoncito = await mandarCartoncito(db, clienteId, t?.nombre ?? "Tu tienda", t?.es_demo ?? false);
    return ok({ verificado: true, telefono_verificado_at: ahora, cartoncito });
  }

  throw new ErrorApi(400, "ENTRADA_INVALIDA", "Acción no válida.");
}));

/** Manda al cliente el link de su cartoncito. false si no salió: el número ya quedó confirmado. */
async function mandarCartoncito(
  db: ReturnType<typeof adminClient>, clienteId: string, tienda: string, esDemo: boolean,
): Promise<boolean> {
  try {
    const { data: s, error } = await db.from("saldos_clientes")
      .select("tienda_id, nombre, telefono, token_publico, whatsapp_permitido").eq("cliente_id", clienteId).maybeSingle();
    if (error) throw error;
    if (!s?.whatsapp_permitido || !mensajes.puedeRecibir(s.telefono, esDemo)) return false;
    const url = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/c/${s.token_publico}`;
    const { puede } = await cuentaParaCobrar(db, s.tienda_id);
    await mensajes.enviarMensaje(s.telefono,
      `${tienda}: Listo ${s.nombre.trim().split(/\s+/)[0]}, tu número quedó confirmado. ` +
      `Este es tu cartoncito: ${url} Ahí ves lo que debes${puede ? " y abonas con CoDi" : ""}.`);
    return true;
  } catch (e) {
    console.error("no se pudo mandar el cartoncito", clienteId, e);
    return false;
  }
}
