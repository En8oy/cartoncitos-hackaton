import { ref, computed, onMounted, onUnmounted, watch, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { consulta, regenerarToken, crearCobro, ErrorApp, walletActualizar } from '../lib/api'
import { guardarCobroLocal } from '../lib/cobroLocal'
import type { Cliente, CobroFila, CobroPublico, Movimiento, SaldoCliente } from '../types/dominio'

/** Datos de un fiado o un ajuste. */
export interface DatosMovimiento {
  monto_centavos: number
  nota?: string | null
  nota_visible?: boolean
}

// Detalle de un cliente para el tendero. id es un ref o getter.
export function useCliente(idRef: MaybeRefOrGetter<string>) {
  const id = computed(() => toValue(idRef))

  const fila: Ref<SaldoCliente | null> = ref(null) // fila de saldos_clientes
  const cliente: Ref<Cliente | null> = ref(null) // fila de clientes (incluye activo)
  const movimientos: Ref<Movimiento[]> = ref([])
  const cobroPendiente: Ref<CobroFila | null> = ref(null)
  /** Estado del recibo (WhatsApp o SMS) de cada abono, por movimiento_id. */
  const recibos: Ref<Record<string, { estado: string; error: string | null; canal: string }>> = ref({})
  const cargando = ref(true)
  const error = ref('')
  let canal: RealtimeChannel | null = null

  async function cargarSaldo(): Promise<void> {
    fila.value = (await consulta(
      supabase.from('saldos_clientes').select('*').eq('cliente_id', id.value).maybeSingle(),
      'No se pudo cargar el saldo.',
    )) as SaldoCliente | null
  }

  async function cargarMovimientos(): Promise<void> {
    movimientos.value = (await consulta(
      supabase.from('movimientos').select('*').eq('cliente_id', id.value)
        .order('created_at', { ascending: false }).limit(100),
      'No se pudieron cargar los movimientos.',
    )) || []
  }

  async function cargarRecibos(): Promise<void> {
    const filas = (await consulta(
      supabase.from('recibos').select('movimiento_id, estado, error, canal').eq('cliente_id', id.value)
        .order('created_at', { ascending: false }).limit(100),
      'No se pudieron cargar los recibos.',
    )) || []
    recibos.value = Object.fromEntries(filas.map((r) => [r.movimiento_id, { estado: r.estado, error: r.error, canal: r.canal }]))
  }

  async function cargarCobro(): Promise<void> {
    const filas = await consulta(
      supabase.from('cobros').select('*').eq('cliente_id', id.value).eq('estado', 'pendiente')
        .order('created_at', { ascending: false }).limit(1),
      'No se pudo revisar si hay un cobro en curso.',
    )
    cobroPendiente.value = filas?.[0] || null
  }

  async function cargar(): Promise<void> {
    error.value = ''
    try {
      const [c] = await Promise.all([
        consulta(supabase.from('clientes').select('*').eq('id', id.value).maybeSingle(), 'No se pudo cargar el cliente.'),
        cargarSaldo(),
        cargarMovimientos(),
        cargarCobro(),
        cargarRecibos().catch(() => {}),
      ])
      cliente.value = c
      if (!c) error.value = 'Este cliente no existe o no es de tu tienda.'
    } catch (e) {
      // consulta() solo lanza ErrorApp.
      error.value = (e as ErrorApp).message
    } finally {
      cargando.value = false
    }
  }

  async function recargarTrasCambio(): Promise<void> {
    try {
      await Promise.all([cargarSaldo(), cargarMovimientos(), cargarCobro()])
      // El recibo o el aviso salen unos segundos después del movimiento.
      setTimeout(() => cargarRecibos().catch(() => {}), 6000)
    } catch { /* se queda lo que había */ }
  }

  function suscribir() {
    if (canal) supabase.removeChannel(canal)
    canal = supabase
      .channel(`cliente-${id.value}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'movimientos', filter: `cliente_id=eq.${id.value}` }, recargarTrasCambio)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'movimientos', filter: `cliente_id=eq.${id.value}` }, recargarTrasCambio)
      .subscribe()
  }

  // ---- acciones ----
  async function fiar({ monto_centavos, nota, nota_visible }: DatosMovimiento): Promise<void> {
    await consulta(
      supabase.from('movimientos').insert({
        cliente_id: id.value, tipo: 'fiado', monto_centavos, nota: nota || null, nota_visible: !!nota_visible,
      }),
      'No se pudo anotar el fiado, intenta de nuevo.',
    )
    walletActualizar(id.value)
    await recargarTrasCambio()
  }

  async function cancelarFiado(movimientoId: string): Promise<void> {
    const borrados = await consulta(
      supabase.from('movimientos').delete().eq('id', movimientoId).eq('tipo', 'fiado').select('id'),
      'No se pudo cancelar el fiado.',
    )
    if (!borrados?.length) {
      throw new ErrorApp('Ya pasaron los 10 minutos. Corrígelo con un ajuste.')
    }
    walletActualizar(id.value)
    await recargarTrasCambio()
  }

  async function ajustar({ monto_centavos, nota, nota_visible }: DatosMovimiento): Promise<void> {
    if (!nota?.trim()) throw new ErrorApp('El ajuste necesita una nota que diga por qué.')
    await consulta(
      supabase.from('movimientos').insert({
        cliente_id: id.value, tipo: 'ajuste', monto_centavos, nota: nota.trim(), nota_visible: !!nota_visible,
      }),
      'No se pudo registrar el ajuste.',
    )
    walletActualizar(id.value)
    await recargarTrasCambio()
  }

  async function cambiarNivel(nivel_id: string): Promise<void> {
    await consulta(supabase.from('clientes').update({ nivel_id }).eq('id', id.value), 'No se pudo cambiar el nivel.')
    walletActualizar(id.value)
    await cargarSaldo()
  }

  async function regenerarLink(): Promise<string> {
    const token = await regenerarToken(id.value)
    await cargarSaldo()
    if (cliente.value) cliente.value = { ...cliente.value, token_publico: token }
    return token
  }

  async function archivar(): Promise<void> {
    await consulta(supabase.from('clientes').update({ activo: false }).eq('id', id.value), 'No se pudo archivar.')
  }

  async function cobrar(monto_centavos: number): Promise<CobroPublico> {
    const r = await crearCobro({ cliente_id: id.value, monto_centavos })
    guardarCobroLocal(r.cobro, r.puede_simular)
    return r.cobro
  }

  onMounted(() => {
    cargar()
    suscribir()
  })
  watch(id, () => {
    cargando.value = true
    cargar()
    suscribir()
  })
  onUnmounted(() => canal && supabase.removeChannel(canal))

  return {
    fila, cliente, movimientos, cobroPendiente, recibos, cargando, error, cargar,
    fiar, cancelarFiado, ajustar, cambiarNivel, regenerarLink, archivar, cobrar,
  }
}

export type UseCliente = ReturnType<typeof useCliente>
