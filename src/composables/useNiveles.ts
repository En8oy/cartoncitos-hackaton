import { ref, type Ref } from 'vue'
import { supabase } from '../lib/supabase'
import { consulta, type ErrorApp } from '../lib/api'
import type { Nivel } from '../types/dominio'

/** Lo que hace falta para guardar un nivel editado. */
export type NivelEditado = Pick<Nivel, 'id' | 'nombre' | 'limite_centavos'>

export function useNiveles() {
  const niveles: Ref<Nivel[]> = ref([])
  const cargando = ref(false)
  const error = ref('')

  async function cargar() {
    cargando.value = true
    error.value = ''
    try {
      niveles.value = (await consulta(
        supabase.from('niveles').select('*').order('orden'),
        'No se pudieron cargar los niveles.',
      )) || []
    } catch (e) {
      // consulta() solo lanza ErrorApp.
      error.value = (e as ErrorApp).message
    } finally {
      cargando.value = false
    }
  }

  async function guardar(nivel: NivelEditado): Promise<Nivel> {
    const fila = await consulta(
      supabase.from('niveles')
        .update({ nombre: nivel.nombre, limite_centavos: nivel.limite_centavos })
        .eq('id', nivel.id).select('*').single(),
      'No se pudo guardar el nivel.',
    )
    niveles.value = niveles.value.map((n) => (n.id === fila.id ? fila : n))
    return fila
  }

  async function agregar(tienda_id: string, nombre: string, limite_centavos: number): Promise<Nivel> {
    const orden = Math.max(0, ...niveles.value.map((n) => n.orden)) + 1
    const fila = await consulta(
      supabase.from('niveles').insert({ tienda_id, nombre, limite_centavos, orden }).select('*').single(),
      'No se pudo agregar el nivel.',
    )
    niveles.value = [...niveles.value, fila]
    return fila
  }

  async function borrar(id: string): Promise<void> {
    await consulta(supabase.from('niveles').delete().eq('id', id), 'No se pudo borrar el nivel.')
    niveles.value = niveles.value.filter((n) => n.id !== id)
  }

  return { niveles, cargando, error, cargar, guardar, agregar, borrar }
}

export type UseNiveles = ReturnType<typeof useNiveles>
