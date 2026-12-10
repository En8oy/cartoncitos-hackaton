import { ref, computed, onMounted, onUnmounted, watch, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { consulta, cancelarCobro, simularPago, crearCobro, type ErrorApp } from '../lib/api'
import { leerCobroLocal, guardarCobroLocal, puedeSimularLocal } from '../lib/cobroLocal'
import { segundosHasta } from '../lib/fechas'
import { useReloj } from './useReloj'
import type { CobroFila, CobroPublico, SaldoCliente } from '../types/dominio'

/**
 * Cobro en la pantalla del tendero: el objeto de crear-cobro (guardado en sessionStorage)
 * o la fila de la tabla cobros (consulta y postgres_changes).
 */
export type CobroEnPantalla = CobroPublico | CobroFila

/** Estado que muestra la pantalla: el de la fila, 'expirado' si ya venció, o 'cargando'. */
export type EstadoPantallaCobro = string

// Cobro en curso (pantalla del tendero). Estado en vivo por postgres_changes
// en cobros (UPDATE, id=eq.<id>) con respaldo de consulta cada 5 s.
export function useCobro(idRef: MaybeRefOrGetter<string>) {
  const id = computed(() => toValue(idRef))
  const local = leerCobroLocal(id.value)

  const cobro: Ref<CobroEnPantalla | null> = ref(local?.cobro || null)
  const puedeSimular = ref(local?.puede_simular ?? puedeSimularLocal())
  const cliente: Ref<SaldoCliente | null> = ref(null) // fila de saldos_clientes
  const cargando = ref(!cobro.value)
  const error = ref('')
  const ahora = useReloj(1000)
  let canal: RealtimeChannel | null = null
  let sondeo: ReturnType<typeof setInterval> | null = null

  const segundos = computed(() => segundosHasta(cobro.value?.expira_at, ahora.value))
  const estado = computed((): EstadoPantallaCobro => {
    const e = cobro.value?.estado
    if (e === 'pendiente' && segundos.value !== null && segundos.value <= 0) return 'expirado'
    return e || 'cargando'
  })

  async function cargarCliente(): Promise<void> {
    if (!cobro.value?.cliente_id) return
    try {
      cliente.value = (await consulta(
        supabase.from('saldos_clientes').select('*').eq('cliente_id', cobro.value.cliente_id).maybeSingle(),
      )) as SaldoCliente | null
    } catch { /* no es crítico */ }
  }

  async function cargar(): Promise<void> {
    try {
      const fila = await consulta(
        supabase.from('cobros').select('*').eq('id', id.value).maybeSingle(),
        'No se pudo cargar el cobro.',
      )
      if (!fila) {
        error.value = 'Este cobro no existe o no es de tu tienda.'
      } else {
        const antes = cobro.value?.estado
        cobro.value = fila
        error.value = ''
        if (!cliente.value || (antes !== fila.estado && fila.estado === 'pagado')) await cargarCliente()
      }
    } catch (e) {
      // consulta() solo lanza ErrorApp.
      if (!cobro.value) error.value = (e as ErrorApp).message
    } finally {
      cargando.value = false
    }
  }

  function suscribir() {
    canal = supabase
      .channel(`cobro-${id.value}`)
      .on<CobroFila>('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cobros', filter: `id=eq.${id.value}` }, (p) => {
        const antes = cobro.value?.estado
        cobro.value = { ...cobro.value, ...p.new }
        if (antes !== 'pagado' && p.new.estado === 'pagado') cargarCliente()
      })
      .subscribe()
  }

  function controlarSondeo() {
    const pendiente = cobro.value?.estado === 'pendiente'
    if (pendiente && !sondeo) sondeo = setInterval(cargar, 5000)
    if (!pendiente && sondeo) {
      clearInterval(sondeo)
      sondeo = null
    }
  }
  watch(() => cobro.value?.estado, controlarSondeo)

  async function cancelar(): Promise<void> {
    const r = await cancelarCobro(id.value)
    if (r?.cobro) cobro.value = { ...cobro.value, ...r.cobro }
    // `!` solo para el tipo: en pantalla siempre hay cobro al cancelar (spread de null no falla).
    else cobro.value = { ...cobro.value!, estado: 'expirado' }
  }

  async function simular(): Promise<void> {
    await simularPago(id.value)
    await cargar()
  }

  // Crea un cobro nuevo por el mismo monto (si hay saldo menor, por el saldo).
  // Se llama con el cobro ya cargado (los `!` no cambian el comportamiento).
  async function generarOtro(): Promise<CobroPublico> {
    await cargarCliente()
    const saldo = cliente.value?.saldo_centavos ?? cobro.value!.monto_centavos
    const monto = Math.min(cobro.value!.monto_centavos, saldo)
    const r = await crearCobro({ cliente_id: cobro.value!.cliente_id, monto_centavos: monto })
    guardarCobroLocal(r.cobro, r.puede_simular)
    return r.cobro
  }

  onMounted(async () => {
    suscribir()
    await cargar()
    controlarSondeo()
  })
  onUnmounted(() => {
    if (canal) supabase.removeChannel(canal)
    clearInterval(sondeo ?? undefined)
  })

  return { cobro, cliente, estado, segundos, puedeSimular, cargando, error, cargar, cancelar, simular, generarOtro }
}

export type UseCobro = ReturnType<typeof useCobro>
