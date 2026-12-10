import { ref, computed, onMounted, onUnmounted, watch, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { obtenerCartoncito, guardarPreferencias, crearCobro, type ErrorApp } from '../lib/api'
import { guardarCobroLocal } from '../lib/cobroLocal'
import { minutosDesde } from '../lib/fechas'
import { useReloj } from './useReloj'
import type { CanalCobro, CartoncitoPublico, CobroPublico, Frecuencia } from '../types/dominio'

/** Payload del broadcast 'actualizado' (p. ej. { cobro_id } cuando entra un pago). */
export interface PayloadActualizado {
  cobro_id?: string
  [clave: string]: unknown
}

export interface OpcionesCartoncito {
  alActualizar?: (payload: PayloadActualizado) => void
}

// Datos públicos del cliente (sin sesión) vía la Edge Function del contrato.
// Tiempo real: broadcast en 'cliente:<token>' + consulta cada 5 s mientras haya cobro pendiente.
export function useCartoncito(tokenRef: MaybeRefOrGetter<string>, { alActualizar }: OpcionesCartoncito = {}) {
  const token = computed(() => toValue(tokenRef))
  const datos: Ref<CartoncitoPublico | null> = ref(null)
  const cargando = ref(true)
  const error = ref('')
  const codigoError: Ref<string | undefined> = ref('')
  const ahora = useReloj(1000)
  let canal: RealtimeChannel | null = null
  let sondeo: ReturnType<typeof setInterval> | null = null

  async function cargar(): Promise<void> {
    try {
      datos.value = await obtenerCartoncito(token.value)
      error.value = ''
      codigoError.value = ''
    } catch (err) {
      // obtenerCartoncito() solo lanza ErrorApp.
      const e = err as ErrorApp
      // Si ya teníamos datos, una falla de red no borra la pantalla.
      if (!datos.value || e.codigo === 'NO_ENCONTRADO') {
        error.value = e.message
        codigoError.value = e.codigo
        if (e.codigo === 'NO_ENCONTRADO') datos.value = null
      }
    } finally {
      cargando.value = false
    }
  }

  // Cobro pendiente que todavía no vence (el servidor ya filtra; aquí se revisa contra el reloj).
  const cobroEnCurso = computed(() => {
    const c = datos.value?.cobro_en_curso || null
    if (!c) return null
    if (c.expira_at && new Date(c.expira_at).getTime() <= ahora.value) return null
    return c
  })
  // La tienda está cobrando en este momento (< 10 min): no se crea otro desde aquí.
  const tiendaCobrando = computed(
    () => cobroEnCurso.value?.origen === 'tienda' && minutosDesde(cobroEnCurso.value.created_at, ahora.value) < 10,
  )

  function suscribir() {
    canal = supabase
      .channel(`cliente:${token.value}`)
      .on('broadcast', { event: 'actualizado' }, (msg) => {
        cargar()
        alActualizar?.(msg?.payload || {})
      })
      .subscribe()
  }

  function controlarSondeo() {
    const hay = !!cobroEnCurso.value
    if (hay && !sondeo) sondeo = setInterval(cargar, 5000)
    if (!hay && sondeo) {
      clearInterval(sondeo)
      sondeo = null
    }
  }
  watch(cobroEnCurso, controlarSondeo)

  async function abonar(monto_centavos: number, canal: CanalCobro = 'qr'): Promise<CobroPublico> {
    const r = await crearCobro({ token: token.value, monto_centavos, canal })
    guardarCobroLocal(r.cobro, r.puede_simular)
    return r.cobro
  }

  async function elegirFrecuencia(frecuencia_pago: Frecuencia): Promise<void> {
    const r = await guardarPreferencias(token.value, frecuencia_pago)
    if (datos.value) {
      datos.value = {
        ...datos.value,
        cliente: { ...datos.value.cliente, frecuencia_pago: r.frecuencia_pago, proxima_fecha_pago: r.proxima_fecha_pago },
      }
    }
  }

  onMounted(() => {
    cargar()
    suscribir()
  })
  onUnmounted(() => {
    if (canal) supabase.removeChannel(canal)
    clearInterval(sondeo ?? undefined)
  })

  return { datos, cargando, error, codigoError, cobroEnCurso, tiendaCobrando, cargar, abonar, elegirFrecuencia, ahora }
}

export type UseCartoncito = ReturnType<typeof useCartoncito>
