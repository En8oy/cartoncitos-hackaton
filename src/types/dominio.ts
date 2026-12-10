// Tipos del dominio compartidos por todo el front.
// Las filas salen de src/types/database.ts (generado con `supabase gen types typescript --linked`);
// las respuestas de las Edge Functions siguen docs/contratos.md.
import type { Tables } from './database'

/**
 * Columnas de la migración del mapa (contratos §10). Se declaran aquí mientras
 * database.ts no las trae; cuando se regenere, la intersección no cambia nada.
 */
export interface CamposMapaTienda {
  lat: number | null
  lng: number | null
  mostrar_en_mapa: boolean
}
export type Tienda = Tables<'tiendas'> & Partial<CamposMapaTienda>
export type Nivel = Tables<'niveles'>
export type Cliente = Tables<'clientes'>
export type Movimiento = Tables<'movimientos'>
export type CobroFila = Tables<'cobros'>
export type Periodo = Tables<'periodos'>
/** Columnas de saldos_clientes que la vista siempre llena (Postgres marca toda columna de vista como nullable). */
type ColumnasFijasSaldo =
  | 'cliente_id' | 'tienda_id' | 'nombre' | 'telefono' | 'token_publico' | 'nivel_nombre' | 'nivel_orden'
  | 'limite_centavos' | 'saldo_centavos' | 'dias_atraso' | 'vencido' | 'toca_hoy' | 'frecuencia_pago'
/** Fila de la vista saldos_clientes (una por cliente activo). */
export type SaldoCliente = Omit<Tables<'saldos_clientes'>, ColumnasFijasSaldo> & {
  [K in ColumnasFijasSaldo & keyof Tables<'saldos_clientes'>]: NonNullable<Tables<'saldos_clientes'>[K]>
}
/** Alias usado por los diálogos de fiar y cobrar. */
export type ClienteSaldo = SaldoCliente

export type TipoMovimiento = 'fiado' | 'abono' | 'ajuste'
export type EstadoCobro = 'pendiente' | 'pagado' | 'expirado'
export type OrigenCobro = 'tienda' | 'cliente'
export type CanalCobro = 'qr' | 'celular'
export type Frecuencia = 'semanal' | 'quincenal' | 'mensual'

/** Objeto cobro que devuelven las Edge Functions (contratos §3). */
export interface CobroPublico {
  id: string
  folio: number | null
  monto_centavos: number
  estado: EstadoCobro
  origen: OrigenCobro
  qr_contenido: string | null
  qr_imagen_url: string | null
  link: string | null
  expira_at: string | null
  created_at: string
  /** Solo en filas leídas directo de la tabla. */
  cliente_id?: string
  monto_pagado_centavos?: number | null
}

export interface RespuestaCobro {
  cobro: CobroPublico
  puede_simular: boolean
}

export interface MovimientoPublico {
  id: string
  tipo: TipoMovimiento
  monto_centavos: number
  nota: string | null
  created_at: string
}

export interface Consentimiento {
  confirmado: boolean
  recordatorios: boolean
}

/** Respuesta de la Edge Function `cartoncito` (página pública /c/:token). */
export interface CartoncitoPublico {
  tienda: { nombre: string; telefono: string | null }
  cliente: {
    nombre: string
    nivel: string
    frecuencia_pago: Frecuencia
    proxima_fecha_pago: string | null
    dias_atraso: number
  }
  saldo_centavos: number
  limite_centavos: number
  /** Cobro pendiente y vigente (cualquier origen), completo para mostrar su QR. */
  cobro_en_curso: CobroPublico | null
  movimientos: MovimientoPublico[]
  puede_simular: boolean
  /** false = la tienda aún no activa su cuenta: no se ofrece abonar. */
  pagos_activos?: boolean
  consentimiento?: Consentimiento
  cobro?: CobroPublico
}

/** Resultado de la RPC simular_dia_de_pago. */
export interface ResultadoDiaDePago {
  cerrados: number
  vencidos: number
  cobrar_hoy: Array<{
    cliente_id: string
    nombre: string
    telefono: string
    token_publico: string
    saldo_centavos: number
    whatsapp_permitido?: boolean
  }>
}

// ---- Mapa de tiendas y directorio DENUE (contratos §10) ----

export type RegionMapa = 'parras' | 'cdmx'
export type OrigenDireccion = 'maps' | 'manual'

/** Respuesta de la RPC mapa_resumen. */
export interface ResumenMapa {
  /** Tiendas no demo que usan Cartoncito. */
  registradas: number
  /** De ellas, las que se muestran en el mapa. */
  en_mapa: number
  /** Misceláneas identificadas en el DENUE, por región (no son usuarias). */
  directorio: Array<{ region: RegionMapa; total: number; vinculadas: number }>
  /** Negocios encontrados en Google Maps por región (solo se guarda su place_id). */
  google: Array<{ region: RegionMapa; total: number; reclamadas: number }>
  fuente: string
}

export type TipoPuntoMapa = 'cartoncito' | 'directorio'

/** Fila de la RPC mapa_puntos. */
export interface PuntoMapa {
  tipo: TipoPuntoMapa
  id: string
  nombre: string
  lat: number
  lng: number
  direccion: string | null
}

/** Rectángulo visible del mapa. */
export interface Rectangulo {
  min_lat: number
  min_lng: number
  max_lat: number
  max_lng: number
}

/** Respuesta de la RPC directorio_ficha (null si no existe). */
export interface FichaDirectorio {
  id: string
  nombre: string
  direccion: string | null
  lat: number
  lng: number
  region: RegionMapa
  vinculada: boolean
}

/** Valor del v-model de CampoDireccion. place_id solo cuando vino de Google. */
export interface Ubicacion {
  direccion: string
  lat: number | null
  lng: number | null
  place_id: string | null
}
