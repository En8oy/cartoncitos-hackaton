import { marca } from '../config/marca'
import { pesos, type CentavosEntrada } from './dinero'

/** Texto opcional: las filas de la vista saldos_clientes traen columnas `string | null`. */
type Texto = string | null | undefined

const base = (): string => (import.meta.env.VITE_APP_URL || window.location.origin).replace(/\/$/, '')

export function linkCliente(token: Texto): string {
  return `${base()}/c/${token}`
}

export function rellenar(plantilla: string, vars: Record<string, Texto>): string {
  return plantilla.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''))
}

export function waLink(telefono: Texto, texto: string): string {
  const numero = String(telefono || '').replace(/\D/g, '')
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
}

export interface DatosWaRecordatorio {
  tienda: Texto
  cliente: Texto
  telefono: Texto
  token: Texto
  saldo_centavos: CentavosEntrada
}

export function waRecordatorio({ tienda, cliente, telefono, token, saldo_centavos }: DatosWaRecordatorio): string {
  const texto = rellenar(marca.whatsapp.recordatorio, {
    tienda, cliente, link: linkCliente(token), saldo: pesos(saldo_centavos),
  })
  return waLink(telefono, texto)
}
