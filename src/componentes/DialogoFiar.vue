<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import { supabase } from '../lib/supabase'
import { avisarFiado, consulta, walletActualizar } from '../lib/api'
import { pesos, aCentavos } from '../lib/dinero'
import Aviso from './Aviso.vue'
import CampoMarca from './CampoMarca.vue'
import CampoMonto from './CampoMonto.vue'
import { celebrarFiado } from '../lib/confeti'
import type { SaldoCliente } from '../types/dominio'

// Fila de saldos_clientes. La vista marca todo como nullable, pero cliente_id
// y nombre vienen siempre de clientes (NOT NULL).
type ClienteSaldo = SaldoCliente

// Ventana única para anotar un fiado desde cualquier pantalla de la tienda.
// abrir(clienteId) la abre con ese cliente; abrir() pide elegir al deudor.
const emit = defineEmits<{
  anotado: [datos: { cliente_id: string; nombre: string; monto_centavos: number }]
}>()

const dlg = ref<HTMLDialogElement | null>(null)
const clientes = ref<ClienteSaldo[]>([])
const cargandoLista = ref(false)
const busqueda = ref('')
const cliente = ref<ClienteSaldo | null>(null) // fila de saldos_clientes
const fijo = ref(false) // abierto desde la ficha: no se puede cambiar de cliente
const monto = ref('')
const nota = ref('')
const visible = ref(false)
const error = ref('')
const ocupado = ref(false)

const normalizar = (s: string | null | undefined) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const filtrados = computed(() => {
  const q = normalizar(busqueda.value).trim()
  const lista = [...clientes.value].sort((a, b) => normalizar(a.nombre).localeCompare(normalizar(b.nombre)))
  if (!q) return lista
  const dig = q.replace(/\D/g, '')
  return lista.filter((c) => normalizar(c.nombre).includes(q) || (dig.length >= 3 && String(c.telefono).includes(dig)))
})

const iniciales = (n: string | null | undefined) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()

async function abrir(clienteId: string | null = null) {
  error.value = ''
  monto.value = ''
  nota.value = ''
  visible.value = false
  busqueda.value = ''
  cliente.value = null
  fijo.value = !!clienteId
  dlg.value?.showModal()
  try {
    if (clienteId) {
      cliente.value = (await consulta(
        supabase.from('saldos_clientes').select('*').eq('cliente_id', clienteId).single(),
        'No se pudo cargar al cliente.',
      )) as ClienteSaldo
    } else {
      cargandoLista.value = true
      clientes.value = ((await consulta(supabase.from('saldos_clientes').select('*'), 'No se pudo cargar tu lista de clientes.')) || []) as ClienteSaldo[]
    }
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    cargandoLista.value = false
  }
}

async function elegir(c: ClienteSaldo) {
  cliente.value = c
  error.value = ''
  await nextTick()
  dlg.value?.querySelector<HTMLInputElement>('input[inputmode="decimal"]')?.focus()
}

async function enviar() {
  const actual = cliente.value
  if (!actual) return
  error.value = ''
  const c = aCentavos(monto.value)
  if (!c || c <= 0) return (error.value = 'Escribe un monto válido.')
  if (c > (actual.disponible_centavos ?? 0)) {
    return (error.value = `Pasa el límite. Le quedan ${pesos(actual.disponible_centavos)} disponibles.`)
  }
  ocupado.value = true
  try {
    const mov = await consulta(
      supabase.from('movimientos').insert({
        cliente_id: actual.cliente_id, tipo: 'fiado', monto_centavos: c,
        nota: nota.value.trim() || null, nota_visible: !!visible.value,
      }).select('id').single(),
      'No se pudo anotar el fiado, intenta de nuevo.',
    )
    walletActualizar(actual.cliente_id)
    avisarFiado(mov.id)
    emit('anotado', { cliente_id: actual.cliente_id, nombre: actual.nombre, monto_centavos: c })
    window.dispatchEvent(new CustomEvent('cartoncito:fiado', { detail: { cliente_id: actual.cliente_id } }))
    dlg.value?.close()
    celebrarFiado() // después de cerrar: el confeti va sobre la página
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    ocupado.value = false
  }
}

defineExpose({ abrir })
</script>

<template>
  <dialog ref="dlg" class="modal modal-bottom sm:modal-middle">
    <div class="modal-box flex max-w-lg flex-col gap-5 p-6 md:p-8">
      <div class="flex items-center justify-between">
        <p class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.15em]">
          <span class="size-2.5 bg-secondary"></span>Anotar fiado
        </p>
        <button class="btn btn-ghost btn-sm btn-circle" aria-label="Cerrar" @click="dlg?.close()">✕</button>
      </div>

      <!-- Paso 1: elegir deudor -->
      <template v-if="!cliente">
        <h3 class="titulo-cartel text-3xl">¿A quién le fías?</h3>
        <CampoMarca v-model="busqueda" etiqueta="Buscar cliente" type="search" placeholder="Nombre o teléfono" autofocus />
        <div v-if="cargandoLista" class="py-6 text-center"><span class="loading loading-spinner"></span></div>
        <ul v-else class="max-h-80 divide-y divide-base-300 overflow-y-auto">
          <li v-for="c in filtrados" :key="c.cliente_id">
            <button class="flex w-full items-center gap-3 rounded-box px-2 py-3 text-left hover:bg-base-200" @click="elegir(c)">
              <span class="avatar-ini" :class="{ 'avatar-vencido': c.vencido }">{{ iniciales(c.nombre) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-bold">{{ c.nombre }}</span>
                <span class="block text-sm opacity-65">{{ c.nivel_nombre }} · le quedan {{ pesos(c.disponible_centavos) }}</span>
              </span>
              <span class="monto font-bold">{{ pesos(c.saldo_centavos) }}</span>
            </button>
          </li>
          <li v-if="!filtrados.length" class="py-6 text-center text-sm opacity-70">Nadie coincide con “{{ busqueda }}”.</li>
        </ul>
      </template>

      <!-- Paso 2: monto -->
      <form v-else class="flex flex-col gap-5" @submit.prevent="enviar">
        <div class="flex items-center gap-3 rounded-box bg-portada p-4 text-portada-texto">
          <span class="avatar-ini avatar-claro">{{ iniciales(cliente.nombre) }}</span>
          <div class="min-w-0 flex-1">
            <p class="titulo truncate text-xl font-extrabold">{{ cliente.nombre }}</p>
            <p class="text-sm opacity-80">Debe {{ pesos(cliente.saldo_centavos) }} · le quedan <b>{{ pesos(cliente.disponible_centavos) }}</b></p>
          </div>
          <button v-if="!fijo" type="button" class="text-xs font-bold underline underline-offset-2" @click="cliente = null">Cambiar</button>
        </div>

        <CampoMonto v-model="monto" etiqueta="¿Cuánto se lleva?" autofocus />
        <CampoMarca v-model="nota" etiqueta="Nota" opcional maxlength="140" placeholder="Qué se llevó" />
        <label class="flex cursor-pointer items-center gap-2 text-sm">
          <input v-model="visible" type="checkbox" class="checkbox checkbox-sm checkbox-secondary" />
          Mostrarle la nota al cliente
        </label>
        <Aviso :texto="error" />
        <button type="submit" class="btn btn-secondary btn-lg w-full" :disabled="ocupado">
          <span v-if="ocupado" class="loading loading-spinner"></span>
          Anotar fiado
        </button>
      </form>

      <Aviso v-if="!cliente" :texto="error" />
    </div>
    <form method="dialog" class="modal-backdrop"><button>cerrar</button></form>
  </dialog>
</template>

<style scoped>
.avatar-ini {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
  font-family: var(--marca-fuente-titulo);
  font-weight: 800;
  font-size: 0.9rem;
}
.avatar-vencido { background: var(--marca-error); color: var(--marca-error-texto); }
.avatar-claro { background: var(--marca-portada-texto); color: var(--marca-portada); }
</style>
