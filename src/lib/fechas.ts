// Fechas en hora de la Ciudad de México.
import type { Frecuencia } from '../types/dominio'

const ZONA = 'America/Mexico_City'

type Fecha = string | null | undefined

// 'YYYY-MM-DD' (date de Postgres) -> "vie 20 dic". Sin conversión de zona.
export function fechaCorta(yyyymmdd: Fecha): string {
  if (!yyyymmdd) return ''
  const [a, m, d] = String(yyyymmdd).slice(0, 10).split('-').map(Number)
  const f = new Date(Date.UTC(a, m - 1, d, 12))
  return new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(f)
}

// timestamptz ISO -> "6 dic, 10:45"
export function fechaHora(iso: Fecha): string {
  if (!iso) return ''
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: ZONA,
  }).format(new Date(iso))
}

// timestamptz ISO -> "6 dic"
export function fechaDia(iso: Fecha): string {
  if (!iso) return ''
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: ZONA }).format(new Date(iso))
}

export function minutosDesde(iso: Fecha, ahora: number = Date.now()): number {
  if (!iso) return Infinity
  return (ahora - new Date(iso).getTime()) / 60000
}

// Segundos restantes hasta iso (negativo si ya pasó). null si no hay fecha.
export function segundosHasta(iso: Fecha, ahora: number = Date.now()): number | null {
  if (!iso) return null
  return Math.floor((new Date(iso).getTime() - ahora) / 1000)
}

export function cuentaRegresiva(segundos: number | null | undefined): string {
  if (segundos === null || segundos === undefined) return ''
  const s = Math.max(0, segundos)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const frecuencias: Record<Frecuencia, string> = {
  semanal: 'Cada semana',
  quincenal: 'Cada quincena',
  mensual: 'Cada mes',
}
