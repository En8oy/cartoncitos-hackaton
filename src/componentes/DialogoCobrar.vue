<script setup lang="ts">
import { ref, computed, nextTick, onUnmounted } from 'vue'
import { RouterLink } from 'vue-router'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { consulta, crearCobro, cancelarCobro, simularPago } from '../lib/api'
import { guardarCobroLocal } from '../lib/cobroLocal'
import { pesos, aCentavos, aPesosInput } from '../lib/dinero'
import Aviso from './Aviso.vue'
import CampoMarca from './CampoMarca.vue'
import CampoMonto from './CampoMonto.vue'
import QrCobro from './QrCobro.vue'
import { celebrarPago } from '../lib/confeti'
import { useCuentaCobro } from '../composables/useCuentaCobro'
import type { CanalCobro, CobroFila, CobroPublico, RespuestaCobro, SaldoCliente } from '../types/dominio'

// Fila de saldos_clientes. La vista marca todo como nullable, pero cliente_id
// y nombre vienen siempre de clientes (NOT NULL).
type ClienteSaldo = SaldoCliente
type Paso = 'elegir' | 'monto' | 'qr' | 'pagado'
type Ocupado = '' | CanalCobro | 'simular' | 'cancelar'

// Ventana única para cobrar con CoDi desde cualquier pantalla de la tienda.
// abrir(clienteId) la abre con ese cliente; abrir() pide elegir al deudor.
// Muestra el QR ahí mismo, con el estado en vivo hasta que se paga.
const emit = defineEmits<{
  pagado: [datos: { nombre: string; monto_centavos: number }]
}>()

const dlg = ref<HTMLDialogElement | null>(null)
const { datos: cuenta, enPruebas, sinCuenta, cargar: cargarCuenta } = useCuentaCobro()
const paso = ref<Paso>('elegir')
const clientes = ref<ClienteSaldo[]>([])
const cargandoLista = ref(false)
const busqueda = ref('')
const cliente = ref<ClienteSaldo | null>(null)
const fijo = ref(false)
const monto = ref('')
const cobro = ref<CobroPublico | null>(null)
const puedeSimular = ref(false)
const saldoFinal = ref<number | null>(null)
const error = ref('')
const ocupado = ref<Ocupado>('')

const ahora = ref(Date.now())
let reloj: ReturnType<typeof setInterval> | undefined
let canal: RealtimeChannel | null = null
let sondeo: ReturnType<typeof setInterval> | undefined

const normalizar = (s: string | null | undefined) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const filtrados = computed(() => {
  const q = normalizar(busqueda.value).trim()
  const conSaldo = clientes.value
    .filter((c) => (c.saldo_centavos ?? 0) >= 1)
    .sort((a, b) => ((b.dias_atraso ?? 0) - (a.dias_atraso ?? 0)) || ((b.saldo_centavos ?? 0) - (a.saldo_centavos ?? 0)))
  if (!q) return conSaldo
  const dig = q.replace(/\D/g, '')
  return conSaldo.filter((c) => normalizar(c.nombre).includes(q) || (dig.length >= 3 && String(c.telefono).includes(dig)))
})
const iniciales = (n: string | null | undefined) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()

const segundos = computed(() => {
  if (!cobro.value?.expira_at) return null
  return Math.max(0, Math.floor((new Date(cobro.value.expira_at).getTime() - ahora.value) / 1000))
})
const expirado = computed(() => cobro.value?.estado === 'expirado' || (cobro.value?.estado === 'pendiente' && segundos.value === 0))
const cuentaRegresiva = computed(() => {
  const s = segundos.value
  if (s === null) return ''
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

function limpiarVivo() {
  if (canal) supabase.removeChannel(canal)
  canal = null
  clearInterval(sondeo)
  clearInterval(reloj)
  sondeo = undefined
  reloj = undefined
}
onUnmounted(limpiarVivo)

async function abrir(clienteId: string | null = null) {
  limpiarVivo()
  error.value = ''
  busqueda.value = ''
  cliente.value = null
  cobro.value = null
  saldoFinal.value = null
  monto.value = ''
  fijo.value = !!clienteId
  paso.value = clienteId ? 'monto' : 'elegir'
  dlg.value?.showModal()
  cargarCuenta(true).catch(() => {}) // solo decide qué se muestra; el servidor valida al cobrar
  try {
    if (clienteId) {
      const c = (await consulta(
        supabase.from('saldos_clientes').select('*').eq('cliente_id', clienteId).single(),
        'No se pudo cargar al cliente.',
      )) as ClienteSaldo
      elegir(c)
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
  monto.value = aPesosInput(Math.max(c.saldo_centavos ?? 0, 0))
  error.value = ''
  paso.value = 'monto'
  await nextTick()
  const input = dlg.value?.querySelector<HTMLInputElement>('input[inputmode="decimal"]')
  input?.focus()
  input?.select()
}

async function generar(canal: CanalCobro = 'qr') {
  if (!cliente.value) return
  error.value = ''
  const c = aCentavos(monto.value)
  if (!c || c < 1) return (error.value = 'El monto mínimo es de $0.01.')
  if (c > (cliente.value.saldo_centavos ?? 0)) return (error.value = `No puede ser mayor a lo que debe (${pesos(cliente.value.saldo_centavos)}).`)
  ocupado.value = canal
  try {
    const r: RespuestaCobro = await crearCobro({ cliente_id: cliente.value.cliente_id, monto_centavos: c, canal })
    guardarCobroLocal(r.cobro, r.puede_simular)
    cobro.value = r.cobro
    puedeSimular.value = !!r.puede_simular
    paso.value = 'qr'
    seguirEnVivo(r.cobro.id)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    ocupado.value = ''
  }
}

function seguirEnVivo(id: string) {
  ahora.value = Date.now() // si no, la cuenta regresiva arranca con la hora en que se abrió la página
  reloj = setInterval(() => (ahora.value = Date.now()), 1000)
  canal = supabase
    .channel(`dlg-cobro-${id}`)
    .on<CobroFila>('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cobros', filter: `id=eq.${id}` }, (p) => {
      actualizar(p.new)
    })
    .subscribe()
  // Respaldo: consulta cada 5 s mientras está pendiente.
  sondeo = setInterval(async () => {
    const { data } = await supabase.from('cobros').select('*').eq('id', id).maybeSingle()
    if (data) actualizar(data as CobroFila)
  }, 5000)
}

// La fila llega de la tabla (estado como string); se mezcla sobre el cobro público.
async function actualizar(fila: CobroFila) {
  const antes = cobro.value?.estado
  cobro.value = { ...cobro.value, ...fila } as CobroPublico
  if (antes !== 'pagado' && fila.estado === 'pagado') {
    limpiarVivo()
    const actual = cliente.value
    if (!actual) return
    paso.value = 'pagado' // antes de pedir el saldo: si no, se asoma "El QR venció"
    const { data } = await supabase.from('saldos_clientes').select('saldo_centavos').eq('cliente_id', actual.cliente_id).maybeSingle()
    saldoFinal.value = data?.saldo_centavos ?? null
    celebrarPago()
    emit('pagado', { nombre: actual.nombre, monto_centavos: fila.monto_pagado_centavos || fila.monto_centavos })
    window.dispatchEvent(new CustomEvent('cartoncito:cobro', { detail: { cliente_id: actual.cliente_id } }))
  } else if (fila.estado !== 'pendiente') {
    limpiarVivo()
  }
}

async function simular() {
  if (!cobro.value) return
  const id = cobro.value.id
  ocupado.value = 'simular'
  error.value = ''
  try {
    await simularPago(id)
    const { data } = await supabase.from('cobros').select('*').eq('id', id).maybeSingle()
    if (data) await actualizar(data as CobroFila)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    ocupado.value = ''
  }
}

async function cancelar() {
  if (!cobro.value) return
  ocupado.value = 'cancelar'
  error.value = ''
  try {
    const r: Partial<RespuestaCobro> | null = await cancelarCobro(cobro.value.id)
    cobro.value = { ...cobro.value, ...(r?.cobro || { estado: 'expirado' as const }) }
    limpiarVivo()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    ocupado.value = ''
  }
}

function otroMonto() {
  limpiarVivo()
  cobro.value = null
  paso.value = 'monto'
}

defineExpose({ abrir })
</script>

<template>
  <dialog ref="dlg" class="modal modal-bottom sm:modal-middle" @close="limpiarVivo">
    <div class="modal-box flex max-w-lg flex-col gap-5 p-6 md:p-8">
      <div class="flex items-center justify-between">
        <p class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.15em]">
          <span class="size-2.5 bg-secondary"></span>Cobrar con CoDi
        </p>
        <button class="btn btn-ghost btn-sm btn-circle" aria-label="Cerrar" @click="dlg?.close()">✕</button>
      </div>

      <!-- Sin cuenta activa no se cobra -->
      <div v-if="sinCuenta && paso !== 'qr' && paso !== 'pagado'" class="flex flex-col gap-4">
        <h3 class="titulo-cartel text-3xl">{{ cuenta?.en_tramite ? 'Tu cuenta está en revisión' : 'Activa tu cuenta para cobrar' }}</h3>
        <p>
          {{ cuenta?.en_tramite
            ? 'Banco de México la está dando de alta en CoDi. Tarda hasta 5 días hábiles y se activa sola.'
            : 'Dinos en qué cuenta quieres recibir tus pagos. El dinero te llega directo del banco de tu cliente.' }}
          Mientras, puedes seguir anotando lo que fías.
        </p>
        <RouterLink :to="{ name: 'ajustes', hash: '#cuenta-cobro' }" class="btn btn-secondary btn-lg" @click="dlg?.close()">
          {{ cuenta?.en_tramite ? 'Ver mi cuenta' : 'Agregar mi cuenta' }}
        </RouterLink>
      </div>

      <!-- Paso 1: elegir deudor -->
      <template v-else-if="paso === 'elegir'">
        <h3 class="titulo-cartel text-3xl">¿A quién le cobras?</h3>
        <CampoMarca v-model="busqueda" etiqueta="Buscar cliente" type="search" placeholder="Nombre o teléfono" autofocus />
        <div v-if="cargandoLista" class="py-6 text-center"><span class="loading loading-spinner"></span></div>
        <ul v-else class="max-h-80 divide-y divide-base-300 overflow-y-auto">
          <li v-for="c in filtrados" :key="c.cliente_id">
            <button class="flex w-full items-center gap-3 rounded-box px-2 py-3 text-left hover:bg-base-200" @click="elegir(c)">
              <span class="avatar-ini" :class="{ 'avatar-vencido': c.vencido }">{{ iniciales(c.nombre) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-bold">{{ c.nombre }}</span>
                <span class="block text-sm opacity-65">
                  {{ c.vencido ? `Vencido · ${c.dias_atraso} d` : c.toca_hoy ? 'Paga hoy' : c.nivel_nombre }}
                </span>
              </span>
              <span class="monto font-bold">{{ pesos(c.saldo_centavos) }}</span>
            </button>
          </li>
          <li v-if="!filtrados.length" class="py-6 text-center text-sm opacity-70">
            {{ busqueda ? `Nadie coincide con “${busqueda}”.` : 'Nadie te debe por ahora.' }}
          </li>
        </ul>
      </template>

      <!-- Encabezado del cliente (pasos 2 a 4) -->
      <div v-if="cliente && paso !== 'elegir' && !(sinCuenta && paso === 'monto')" class="flex items-center gap-3 rounded-box bg-portada p-4 text-portada-texto">
        <span class="avatar-ini avatar-claro">{{ iniciales(cliente.nombre) }}</span>
        <div class="min-w-0 flex-1">
          <p class="titulo truncate text-xl font-extrabold">{{ cliente.nombre }}</p>
          <p class="text-sm opacity-80">Debe {{ pesos(cliente.saldo_centavos) }}</p>
        </div>
        <button v-if="!fijo && paso === 'monto'" type="button" class="text-xs font-bold underline underline-offset-2" @click="paso = 'elegir'">Cambiar</button>
      </div>

      <!-- Paso 2: monto -->
      <form v-if="paso === 'monto' && !sinCuenta" class="flex flex-col gap-5" @submit.prevent="generar()">
        <CampoMonto v-model="monto" etiqueta="¿Cuánto va a abonar?" :ayuda="`Puede ser todo o una parte, desde $0.01.`" />
        <Aviso :texto="error" />
        <div class="grid gap-2 sm:grid-cols-2">
          <button type="submit" class="btn btn-secondary btn-lg" :disabled="!!ocupado || !cliente">
            <span v-if="ocupado === 'qr'" class="loading loading-spinner"></span>
            Mostrar QR
          </button>
          <button type="button" class="btn btn-lg btn-ghost border-2 border-secondary" :disabled="!!ocupado || !cliente" @click="generar('celular')">
            <span v-if="ocupado === 'celular'" class="loading loading-spinner"></span>
            Enviar a su celular
          </button>
        </div>
        <p v-if="enPruebas" class="rounded-box border-2 border-secondary p-3 text-sm">
          <b>Tienda demo:</b> el cobro es real, llega a la cuenta de pruebas de Pey y no se devuelve.
          <RouterLink :to="{ name: 'ajustes', hash: '#cuenta-cobro' }" class="font-bold underline underline-offset-2" @click="dlg?.close()">Ver mi cuenta</RouterLink>
        </p>
        <p class="text-xs opacity-65">"Enviar a su celular" le manda la solicitud de pago a la app de su banco; su número debe estar registrado en CoDi.</p>
      </form>

      <!-- Paso 3: QR para enseñar al cliente -->
      <div v-if="paso === 'qr' && cobro" class="flex flex-col items-center gap-4 text-center">
        <p class="titulo-cartel monto text-5xl">{{ pesos(cobro.monto_centavos) }}</p>
        <p v-if="cobro.folio" class="-mt-2 text-xs font-extrabold uppercase tracking-[0.15em] opacity-70">Folio {{ String(cobro.folio).padStart(6, '0') }}</p>
        <template v-if="!expirado && cobro.estado === 'pendiente'">
          <span class="flex items-center gap-2 text-sm font-semibold">
            <span class="loading loading-ring loading-xs"></span> Esperando pago · vence en {{ cuentaRegresiva }}
          </span>
          <template v-if="cobro.qr_contenido || cobro.qr_imagen_url || cobro.link">
            <QrCobro :cobro="cobro" :tamano="230" />
            <p class="text-sm opacity-75">Que lo escanee con la app de su banco y apruebe el pago.</p>
          </template>
          <template v-else>
            <p class="titulo text-2xl font-extrabold">Solicitud enviada a su celular</p>
            <p class="text-sm opacity-75">Le llegó a la app de su banco ({{ cliente?.telefono }}). En cuanto la apruebe, aquí lo verás.</p>
          </template>
          <Aviso :texto="error" />
          <div class="grid w-full gap-2" :class="puedeSimular ? 'grid-cols-2' : 'grid-cols-1'">
            <button v-if="puedeSimular" class="btn btn-secondary" :disabled="!!ocupado" @click="simular">
              <span v-if="ocupado === 'simular'" class="loading loading-spinner loading-sm"></span>
              Simular pago
            </button>
            <button class="btn btn-ghost border-2 border-base-300" :disabled="!!ocupado" @click="cancelar">
              <span v-if="ocupado === 'cancelar'" class="loading loading-spinner loading-sm"></span>
              Cancelar cobro
            </button>
          </div>
          <RouterLink :to="{ name: 'cobro', params: { id: cobro.id } }" class="text-xs font-semibold underline underline-offset-2 opacity-70" @click="dlg?.close()">
            Ver en pantalla completa
          </RouterLink>
        </template>
        <template v-else>
          <p class="font-semibold">{{ cobro.estado === 'expirado' && !expirado ? 'Cobro cancelado.' : 'El QR venció.' }}</p>
          <button class="btn btn-secondary w-full" @click="otroMonto">Generar otro</button>
        </template>
      </div>

      <!-- Paso 4: pagado -->
      <div v-if="paso === 'pagado' && cobro" class="flex flex-col items-center gap-3 py-2 text-center">
        <div class="palomita">✓</div>
        <p class="titulo-cartel text-4xl">¡Pago recibido!</p>
        <p v-if="cobro.folio" class="text-xs font-extrabold uppercase tracking-[0.15em] opacity-70">Folio {{ String(cobro.folio).padStart(6, '0') }}</p>
        <p class="text-lg">
          Abonó <b class="monto">{{ pesos(cobro.monto_pagado_centavos || cobro.monto_centavos) }}</b>
          <template v-if="saldoFinal !== null"> · ahora debe <b class="monto">{{ pesos(Math.max(saldoFinal, 0)) }}</b></template>
        </p>
        <button class="btn btn-primary mt-2 w-full" @click="dlg?.close()">Listo</button>
      </div>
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
.palomita {
  display: grid;
  place-items: center;
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 999px;
  background: var(--marca-exito);
  color: var(--marca-exito-texto);
  font-size: 2.25rem;
  font-weight: 800;
}
</style>
