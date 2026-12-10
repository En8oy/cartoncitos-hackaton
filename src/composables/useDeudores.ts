import { ref, computed, onMounted, onUnmounted, type Ref } from 'vue'
import { supabase } from '../lib/supabase'
import { consulta, type ErrorApp } from '../lib/api'
import type { SaldoCliente } from '../types/dominio'

// Lista de deudores desde la vista saldos_clientes (solo clientes activos).
export function useDeudores() {
  const clientes: Ref<SaldoCliente[]> = ref([])
  const cargando = ref(true)
  const error = ref('')
  const busqueda = ref('')

  async function cargar() {
    error.value = ''
    try {
      clientes.value = ((await consulta(
        supabase.from('saldos_clientes').select('*').order('nombre'),
        'No se pudo cargar la lista de clientes.',
      )) || []) as SaldoCliente[]
    } catch (e) {
      // consulta() solo lanza ErrorApp.
      error.value = (e as ErrorApp).message
    } finally {
      cargando.value = false
    }
  }

  const normalizar = (s: string | null | undefined): string => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

  const ordenados = computed(() =>
    [...clientes.value].sort(
      (a, b) => (b.dias_atraso || 0) - (a.dias_atraso || 0) || (b.saldo_centavos || 0) - (a.saldo_centavos || 0),
    ),
  )

  const filtrados = computed(() => {
    const q = normalizar(busqueda.value).trim()
    if (!q) return ordenados.value
    const qDigitos = q.replace(/\D/g, '')
    return ordenados.value.filter(
      (c) => normalizar(c.nombre).includes(q) || (qDigitos.length >= 3 && String(c.telefono).includes(qDigitos)),
    )
  })

  const totalPorCobrar = computed(() =>
    clientes.value.reduce((s, c) => s + Math.max(c.saldo_centavos || 0, 0), 0),
  )
  const cobrarHoy = computed(() => clientes.value.filter((c) => c.toca_hoy))
  const vencidos = computed(() => clientes.value.filter((c) => c.vencido))

  // Recargar al volver a la pestaña (p. ej. después de mandar un WhatsApp).
  const alVolver = () => document.visibilityState === 'visible' && cargar()
  onMounted(() => {
    cargar()
    document.addEventListener('visibilitychange', alVolver)
  })
  onUnmounted(() => document.removeEventListener('visibilitychange', alVolver))

  return { clientes, filtrados, busqueda, totalPorCobrar, cobrarHoy, vencidos, cargando, error, cargar }
}

export type UseDeudores = ReturnType<typeof useDeudores>
