// Dinero: por dentro siempre centavos enteros; en pantalla, pesos con dos decimales.
const formato = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Monto en centavos tal como llega de la BD (las vistas lo dan como `number | null`). */
export type CentavosEntrada = number | string | null | undefined

export function pesos(centavos: CentavosEntrada): string {
  const n = Number(centavos) || 0
  return formato.format(n / 100)
}

// Igual que pesos() pero sin signo (para "saldo a favor").
export function pesosAbs(centavos: CentavosEntrada): string {
  return pesos(Math.abs(Number(centavos) || 0))
}

// "85", "85.5", "$1,250.50" -> centavos enteros. null si no es un monto válido.
export function aCentavos(texto: string | number | null | undefined): number | null {
  if (texto === null || texto === undefined) return null
  const limpio = String(texto).replace(/[$\s,]/g, '')
  if (!/^\d+(\.\d{0,2})?$/.test(limpio)) return null
  const c = Math.round(parseFloat(limpio) * 100)
  return Number.isFinite(c) ? c : null
}

// Centavos -> texto para un input en pesos ("85.00").
export function aPesosInput(centavos: CentavosEntrada): string {
  const n = Number(centavos) || 0
  return (n / 100).toFixed(2)
}
