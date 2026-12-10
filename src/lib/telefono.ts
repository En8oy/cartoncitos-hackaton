// Teléfonos en E.164. Por omisión, México (+52).
const E164 = /^\+[1-9][0-9]{7,14}$/

export function aE164(entrada: string | null | undefined, lada = '52'): string | null {
  if (!entrada) return null
  const texto = String(entrada).trim()
  let digitos = texto.replace(/\D/g, '')
  if (texto.startsWith('+')) {
    const r = '+' + digitos
    return E164.test(r) ? r : null
  }
  if (digitos.startsWith('00')) digitos = digitos.slice(2)
  else if (digitos.length === 10) digitos = lada + digitos
  else if (digitos.length === 13 && digitos.startsWith('521')) digitos = '52' + digitos.slice(3)
  const r = '+' + digitos
  return E164.test(r) ? r : null
}

// +525512345678 -> 55 1234 5678 (solo para mostrar)
export function telefonoBonito(e164: string | null | undefined): string {
  if (!e164) return ''
  const m = /^\+52(\d{2})(\d{4})(\d{4})$/.exec(e164)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : e164
}
