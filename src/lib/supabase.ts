import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database'

const url = import.meta.env.VITE_SUPABASE_URL
const llave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabaseConfigurado = Boolean(url && llave)

if (!supabaseConfigurado) {
  console.warn('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_PUBLISHABLE_KEY en el entorno.')
}

// Con valores de relleno para que la app cargue y muestre errores amables
// en lugar de romperse si falta la configuración.
export const supabase = createClient<Database>(url || 'http://localhost:54321', llave || 'sin-llave', {
  auth: { persistSession: true, autoRefreshToken: true },
})
