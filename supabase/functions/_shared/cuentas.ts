// Cuentas donde cada tienda recibe sus cobros (tabla cuentas_cobro).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import * as pey from "./pey.ts";

export interface CuentaCobro {
  id: string;
  tienda_id: string;
  pey_id: string | null;
  titular: string;
  entidad: pey.Entidad;
  clabe_ultimos4: string;
  banco: string | null;
  estado: pey.EstadoCuenta;
  error: string | null;
  created_at: string;
}

/** Dígito verificador de la CLABE (pesos 3, 7, 1). */
export function clabeValida(clabe: string): boolean {
  if (!/^[0-9]{18}$/.test(clabe)) return false;
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += (Number(clabe[i]) * pesos[i % 3]) % 10;
  return (10 - (suma % 10)) % 10 === Number(clabe[17]);
}

const BANCOS: Record<string, string> = {
  "002": "Banamex", "012": "BBVA", "014": "Santander", "021": "HSBC", "030": "BanBajío", "036": "Inbursa",
  "044": "Scotiabank", "058": "Banregio", "062": "Afirme", "072": "Banorte", "127": "Banco Azteca",
  "137": "BanCoppel", "638": "Nu", "646": "STP", "722": "Mercado Pago",
};
export const bancoDe = (clabe: string): string | null => BANCOS[clabe.slice(0, 3)] ?? null;

/** La cuenta activa más reciente de la tienda, o null si todavía no tiene. */
export async function cuentaActiva(db: SupabaseClient, tiendaId: string): Promise<CuentaCobro | null> {
  const { data, error } = await db.from("cuentas_cobro").select("*")
    .eq("tienda_id", tiendaId).eq("estado", "activa")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as CuentaCobro | null;
}

/**
 * Si la tienda puede cobrar y en qué cuenta. Sin cuenta activa no se cobra. Solo la tienda
 * demo usa la cuenta de pruebas (cuenta = null: la ligada a la API key).
 */
export async function cuentaParaCobrar(db: SupabaseClient, tiendaId: string): Promise<{ puede: boolean; cuenta: CuentaCobro | null }> {
  const { data: t, error } = await db.from("tiendas").select("es_demo").eq("id", tiendaId).single();
  if (error) throw error;
  if (t.es_demo) return { puede: true, cuenta: null };
  const cuenta = await cuentaActiva(db, tiendaId);
  return { puede: !!cuenta, cuenta };
}

/** Revisa en Pey todas las cuentas en trámite. Una que falle no detiene a las demás. */
export async function sincronizarPendientes(db: SupabaseClient): Promise<{ revisadas: number; activadas: number }> {
  const { data, error } = await db.from("cuentas_cobro").select("*").in("estado", ["pendiente", "procesando"]);
  if (error) throw error;
  const r = { revisadas: 0, activadas: 0 };
  for (const c of (data ?? []) as CuentaCobro[]) {
    try {
      r.revisadas++;
      if ((await sincronizar(db, c)).estado === "activa") r.activadas++;
    } catch (e) {
      console.error("no se pudo revisar la cuenta", c.id, e);
    }
  }
  return r;
}

/** Pregunta a Pey el estado de una cuenta en trámite y lo guarda. */
export async function sincronizar(db: SupabaseClient, c: CuentaCobro): Promise<CuentaCobro> {
  if (!c.pey_id || (c.estado !== "pendiente" && c.estado !== "procesando")) return c;
  const r = await pey.consultarCuenta(c.pey_id);
  if (r.estado === c.estado) return c;
  const cambios = { estado: r.estado, error: r.error, actualizado_at: new Date().toISOString() };
  const { error } = await db.from("cuentas_cobro").update(cambios).eq("id", c.id);
  if (error) throw error;
  return { ...c, ...cambios };
}
