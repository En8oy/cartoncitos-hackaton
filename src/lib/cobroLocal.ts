// Guarda en sessionStorage el cobro recién creado (con QR y puede_simular)
// para pintarlo al navegar o recargar la pantalla de cobro.
import type { CobroPublico } from '../types/dominio'

/** Lo que se guarda por cobro en sessionStorage. */
export interface CobroLocal {
  cobro: CobroPublico
  puede_simular: boolean
}

const clave = (id: string): string => `cobro:${id}`

export function guardarCobroLocal(cobro: CobroPublico, puede_simular?: boolean): void {
  try {
    sessionStorage.setItem(clave(cobro.id), JSON.stringify({ cobro, puede_simular: !!puede_simular }))
    if (puede_simular !== undefined) sessionStorage.setItem('puede_simular', puede_simular ? '1' : '0')
  } catch { /* sin almacenamiento: no pasa nada */ }
}

export function leerCobroLocal(id: string): CobroLocal | null {
  try {
    return JSON.parse(sessionStorage.getItem(clave(id)) || 'null')
  } catch {
    return null
  }
}

export function puedeSimularLocal(): boolean {
  try {
    return sessionStorage.getItem('puede_simular') === '1'
  } catch {
    return false
  }
}
