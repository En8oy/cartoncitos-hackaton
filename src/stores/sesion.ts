import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '../lib/supabase'
import { consulta, traducirError, ErrorApp } from '../lib/api'
import type { User } from '@supabase/supabase-js'
import type { TablesInsert, TablesUpdate } from '../types/database'
import type { CamposMapaTienda, OrigenDireccion, Tienda } from '../types/dominio'

export interface DatosTiendaNueva {
  nombre: string
  telefono?: string | null
  direccion?: string | null
  lat?: number | null
  lng?: number | null
  /** Solo cuando la dirección salió del autocompletado de Google. */
  place_id?: string | null
  mostrar_en_mapa?: boolean
}

export type CambiosTienda = TablesUpdate<'tiendas'> & Partial<CamposMapaTienda>

/** origen = 'maps' cuando la dirección vino de Google (trae place_id). */
export const origenDireccion = (place_id?: string | null): OrigenDireccion => (place_id ? 'maps' : 'manual')

// place_id es único en tiendas: si choca, el mensaje genérico de duplicado confunde.
function errorDireccionRepetida(e: unknown, place_id?: string | null): unknown {
  if (place_id && e instanceof ErrorApp && e.codigo === 'DUPLICADO') {
    return new ErrorApp('Otra tienda ya registró esa dirección de Google. Escríbela a mano o marca tu tienda en el mapa.', 'DIRECCION_REPETIDA')
  }
  return e
}

// Estado global: solo la sesión y la tienda del usuario (una por usuario).
export const useSesion = defineStore('sesion', () => {
  const usuario = ref<User | null>(null)
  const tienda = ref<Tienda | null>(null)
  const tiendaCargada = ref(false) // true cuando ya sabemos si tiene tienda
  const errorTienda = ref('')
  let promesaInicio: Promise<void> | null = null

  const esDemo = computed(() => !!tienda.value?.es_demo)

  async function cargarTienda(): Promise<void> {
    errorTienda.value = ''
    if (!usuario.value) {
      tienda.value = null
      tiendaCargada.value = true
      return
    }
    try {
      tienda.value = await consulta(
        supabase.from('tiendas').select('*').eq('user_id', usuario.value.id).maybeSingle(),
        'No se pudo cargar tu tienda.',
      )
      tiendaCargada.value = true
    } catch (e) {
      // consulta() solo lanza ErrorApp.
      errorTienda.value = (e as ErrorApp).message
      tiendaCargada.value = false
    }
  }

  function iniciar(): Promise<void> {
    if (promesaInicio) return promesaInicio
    promesaInicio = (async () => {
      try {
        const { data } = await supabase.auth.getSession()
        usuario.value = data.session?.user ?? null
      } catch {
        usuario.value = null
      }
      await cargarTienda()
      supabase.auth.onAuthStateChange((evento, sesion) => {
        // Sin await aquí: supabase-js recomienda no llamar a la API dentro del callback.
        usuario.value = sesion?.user ?? null
        if (evento === 'SIGNED_OUT') {
          tienda.value = null
          tiendaCargada.value = true
        }
      })
    })()
    return promesaInicio
  }

  async function entrar(correo: string, contrasena: string): Promise<void> {
    const { data, error } = await supabase.auth
      .signInWithPassword({ email: correo, password: contrasena })
      .catch((e: unknown) => ({ data: null, error: e }))
    if (error) throw traducirError(error, 'No se pudo entrar, intenta de nuevo.')
    // Sin error, supabase-js siempre trae data (la rama .catch siempre trae error).
    usuario.value = data!.user
    await cargarTienda()
    if (errorTienda.value) throw new ErrorApp(errorTienda.value)
  }

  async function registrarse(correo: string, contrasena: string): Promise<void> {
    const { data, error } = await supabase.auth
      .signUp({ email: correo, password: contrasena })
      .catch((e: unknown) => ({ data: null, error: e }))
    if (error) throw traducirError(error, 'No se pudo crear la cuenta, intenta de nuevo.')
    // Sin error, supabase-js siempre trae data (la rama .catch siempre trae error).
    if (!data!.session) {
      throw new ErrorApp('La cuenta se creó, pero hace falta confirmar el correo antes de entrar.')
    }
    usuario.value = data!.user
    tienda.value = null
    tiendaCargada.value = true
  }

  async function crearTienda(datos: DatosTiendaNueva): Promise<void> {
    const { nombre, telefono, direccion, lat, lng, place_id, mostrar_en_mapa } = datos
    // Variable con tipo (no literal) para admitir las columnas del mapa aunque database.ts no las traiga aún.
    const fila: TablesInsert<'tiendas'> & Partial<CamposMapaTienda> = {
      user_id: usuario.value!.id,
      nombre,
      telefono: telefono || null,
      direccion: direccion || null,
      place_id: place_id || null,
      origen: origenDireccion(place_id),
      lat: lat ?? null,
      lng: lng ?? null,
      mostrar_en_mapa: !!mostrar_en_mapa,
    }
    try {
      tienda.value = await consulta(
        supabase.from('tiendas').insert(fila).select('*').single(),
        'No se pudo registrar la tienda, intenta de nuevo.',
      )
    } catch (e) {
      throw errorDireccionRepetida(e, place_id)
    }
    tiendaCargada.value = true
  }

  async function actualizarTienda(cambios: CambiosTienda): Promise<void> {
    try {
      tienda.value = await consulta(
        supabase.from('tiendas').update(cambios).eq('id', tienda.value!.id).select('*').single(),
        'No se pudieron guardar los datos.',
      )
    } catch (e) {
      throw errorDireccionRepetida(e, cambios.place_id)
    }
  }

  async function salir(): Promise<void> {
    await supabase.auth.signOut().catch(() => {})
    usuario.value = null
    tienda.value = null
    tiendaCargada.value = true
  }

  return {
    usuario, tienda, tiendaCargada, errorTienda, esDemo,
    iniciar, cargarTienda, entrar, registrarse, crearTienda, actualizarTienda, salir,
  }
})
