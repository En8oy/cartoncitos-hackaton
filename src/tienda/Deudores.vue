<script setup lang="ts">
import { ref, computed, inject, onMounted, onUnmounted } from 'vue'
import { RouterLink } from 'vue-router'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useDeudores } from '../composables/useDeudores'
import { useSesion } from '../stores/sesion'
import { pesos, pesosAbs } from '../lib/dinero'
import { fechaCorta } from '../lib/fechas'
import { waRecordatorio } from '../lib/enlaces'
import type { SaldoCliente } from '../types/dominio'
import Aviso from '../componentes/Aviso.vue'
import Cargando from '../componentes/Cargando.vue'
import CampoMarca from '../componentes/CampoMarca.vue'
import { useCuentaCobro } from '../composables/useCuentaCobro'

const sesion = useSesion()
const abrirFiar = inject<(id?: string | null) => void>('abrirFiar', () => {})
const abrirCobrar = inject<(id?: string | null) => void>('abrirCobrar', () => {})
const { datos: cuenta, sinCuenta, cargar: cargarCuenta } = useCuentaCobro()
const revisando = ref(false)
const revisada = ref(false) // se revisó y no cambió: el botón lo dice unos segundos
async function revisarCuenta() {
  revisando.value = true
  try {
    await cargarCuenta(true)
    revisada.value = true
    setTimeout(() => (revisada.value = false), 4000)
  } catch { /* sin conexión: se queda el último estado */ } finally {
    revisando.value = false
  }
}
const { clientes, filtrados, busqueda, totalPorCobrar, cobrarHoy, vencidos, cargando, error, cargar } = useDeudores()

const wa = (c: SaldoCliente) =>
  waRecordatorio({
    tienda: sesion.tienda?.nombre, cliente: c.nombre, telefono: c.telefono,
    token: c.token_publico, saldo_centavos: c.saldo_centavos,
  })

// ---- Últimos 30 días ----
const cobrado30 = ref(0)
const fiado30 = ref(0)
async function cargarMes() {
  const desde = new Date(Date.now() - 30 * 864e5).toISOString()
  const { data } = await supabase.from('movimientos').select('tipo, monto_centavos').gte('created_at', desde).in('tipo', ['abono', 'fiado'])
  cobrado30.value = (data || []).filter((m) => m.tipo === 'abono').reduce((t, m) => t + m.monto_centavos, 0)
  fiado30.value = (data || []).filter((m) => m.tipo === 'fiado').reduce((t, m) => t + m.monto_centavos, 0)
}
const recargar = () => { cargar(); cargarMes() }
// En vivo: un abono o fiado de cualquier cliente de la tienda (RLS filtra los ajenos),
// aunque el cliente pague desde su link.
let canal: RealtimeChannel | null = null
onMounted(() => {
  cargarMes()
  cargarCuenta(true).catch(() => {}) // solo decide el aviso de la cuenta
  canal = supabase
    .channel('tablero')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'movimientos' }, recargar)
    .subscribe()
  window.addEventListener('cartoncito:fiado', recargar)
  window.addEventListener('cartoncito:cobro', recargar)
})
onUnmounted(() => {
  if (canal) supabase.removeChannel(canal)
  window.removeEventListener('cartoncito:fiado', recargar)
  window.removeEventListener('cartoncito:cobro', recargar)
})

const totalVencido = computed(() => vencidos.value.reduce((t, c) => t + Math.max(c.saldo_centavos, 0), 0))
const pctVencido = computed(() => (totalPorCobrar.value > 0 ? (totalVencido.value / totalPorCobrar.value) * 100 : 0))
const vencidosOrden = computed(() => [...vencidos.value].sort((a, b) => b.dias_atraso - a.dias_atraso))

// ---- Filtros de la lista ----
const filtro = ref<string>('todos')
const filtros = computed(() => [
  { id: 'todos', texto: 'Todos', n: clientes.value.length },
  { id: 'vencidos', texto: 'Vencidos', n: vencidos.value.length },
  { id: 'hoy', texto: 'Cobrar hoy', n: cobrarHoy.value.length },
  { id: 'corriente', texto: 'Al corriente', n: clientes.value.filter((c) => !c.vencido && !c.toca_hoy).length },
])
const lista = computed(() => {
  const f = filtro.value
  if (f === 'vencidos') return filtrados.value.filter((c) => c.vencido)
  if (f === 'hoy') return filtrados.value.filter((c) => c.toca_hoy)
  if (f === 'corriente') return filtrados.value.filter((c) => !c.vencido && !c.toca_hoy)
  return filtrados.value
})

const iniciales = (nombre: string | null | undefined) =>
  String(nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
const uso = (c: SaldoCliente) => {
  // Las columnas de la vista son anulables; null se trataba como 0.
  const limite = c.limite_centavos ?? 0
  return limite > 0 ? Math.min(100, Math.max(0, ((c.saldo_centavos ?? 0) / limite) * 100)) : 0
}
</script>

<template>
  <div class="py-8">
    <Aviso :texto="error" :reintentar="recargar" class="mb-5" />
    <div v-if="sinCuenta" class="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-box border-2 border-secondary p-5">
      <div class="min-w-0 flex-1 basis-72">
        <p class="titulo text-xl font-extrabold">{{ cuenta?.en_tramite ? 'Tu cuenta está en revisión' : 'Activa tu cuenta para recibir tus pagos' }}</p>
        <p class="mt-1 text-sm opacity-75">
          {{ cuenta?.en_tramite
            ? 'Tarda hasta 5 días hábiles. La revisamos todos los días; mientras, sigue anotando lo que fías.'
            : 'Ya puedes anotar lo que fías. Para cobrar con CoDi, dinos en qué cuenta quieres el dinero.' }}
        </p>
      </div>
      <button v-if="cuenta?.en_tramite" type="button" class="btn btn-secondary" :disabled="revisando" @click="revisarCuenta">
        <span v-if="revisando" class="loading loading-spinner loading-sm"></span>{{ revisada ? 'Sigue en revisión' : 'Revisar ahora' }}
      </button>
      <RouterLink v-else :to="{ name: 'ajustes', hash: '#cuenta-cobro' }" class="btn btn-secondary">Agregar mi cuenta</RouterLink>
    </div>

    <div class="bento">
      <!-- 1. Por cobrar (grande) -->
      <section class="t-total rounded-box bg-portada p-5 text-portada-texto sm:p-7 md:p-8">
        <!-- En celular no hay barra superior: aquí va el nombre de la tienda -->
        <div class="mb-5 flex items-center justify-between gap-3 lg:hidden">
          <span class="titulo-cartel truncate text-lg">{{ sesion.tienda?.nombre || 'Mi tienda' }}</span>
          <span v-if="sesion.esDemo" class="shrink-0 rounded-full border-2 border-secondary px-2.5 py-0.5 text-xs font-bold uppercase tracking-widest text-secondary">Demo</span>
        </div>
        <p class="etiqueta"><span class="cuadrito"></span>Por cobrar</p>
        <p class="titulo-cartel monto cifra-grande mt-3">{{ pesos(totalPorCobrar) }}</p>

        <div class="mt-auto pt-8">
          <div class="barra-mix" :title="`${Math.round(pctVencido)}% está vencido`">
            <span class="mix-vencido" :style="{ width: pctVencido + '%' }"></span>
          </div>
          <div class="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <span><b class="titulo text-2xl">{{ clientes.length }}</b> clientes</span>
            <span><b class="titulo text-2xl text-secondary">{{ pesos(totalVencido) }}</b> vencido</span>
            <span><b class="titulo text-2xl">{{ cobrarHoy.length }}</b> cobran hoy</span>
          </div>
          <p class="mt-4 border-t border-portada-texto/15 pt-3 text-sm opacity-80">
            Últimos 30 días: cobraste <b class="monto text-success">{{ pesos(cobrado30) }}</b> con CoDi · fiaste <b class="monto">{{ pesos(fiado30) }}</b>
          </p>
        </div>
      </section>

      <!-- 2. Acciones principales -->
      <div class="t-acciones">
        <button type="button" class="accion accion-cobrar" @click="abrirCobrar()">
          <span class="accion-icono" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v1M14 20h1M17 20h4v-3" /></svg>
          </span>
          <span class="accion-texto">
            <span class="titulo-cartel block text-3xl md:text-4xl">Cobrar con CoDi</span>
            <span class="mt-1 block text-sm opacity-85">{{ sinCuenta ? 'Se activa cuando tu cuenta esté lista.' : 'Busca al cliente y enséñale el QR o mándalo a su celular.' }}</span>
          </span>
          <span class="accion-flecha" aria-hidden="true">→</span>
        </button>

        <button type="button" class="accion accion-fiar" @click="abrirFiar()">
          <span class="accion-icono" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </span>
          <span class="accion-texto">
            <span class="titulo-cartel block text-2xl md:text-3xl">Anotar fiado</span>
            <span class="mt-1 block text-sm opacity-80">Lo que se lleva hoy.</span>
          </span>
        </button>

        <RouterLink :to="{ name: 'cliente-nuevo' }" class="accion accion-alta">
          <span class="accion-icono" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4" /><path d="M3 21a7 7 0 0 1 14 0M19 8v6M16 11h6" /></svg>
          </span>
          <span class="accion-texto">
            <span class="titulo-cartel block text-2xl md:text-3xl">Dar de alta</span>
            <span class="mt-1 block text-sm opacity-75">Cliente nuevo.</span>
          </span>
        </RouterLink>
      </div>

      <!-- 3. Lista de deudores (alta, scroll propio) -->
      <section class="t-lista flex flex-col rounded-box bg-base-100 p-4 sm:p-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <p class="etiqueta"><span class="cuadrito"></span>Deudores</p>
          <div class="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar clientes">
            <button
              v-for="f in filtros"
              :key="f.id"
              role="tab"
              :aria-selected="filtro === f.id"
              class="chip"
              :class="{ 'chip-activo': filtro === f.id }"
              @click="filtro = f.id"
            >{{ f.texto }} <span class="chip-n">{{ f.n }}</span></button>
          </div>
        </div>
        <div class="mt-4">
          <CampoMarca v-model="busqueda" etiqueta="Buscar" type="search" placeholder="Nombre o teléfono" />
        </div>

        <Cargando v-if="cargando" class="mt-6" />
        <p v-else-if="!error && !clientes.length" class="py-12 text-center text-base-content/70">
          Aún no tienes clientes. Da de alta al primero.
        </p>
        <p v-else-if="!error && !lista.length" class="py-12 text-center text-base-content/70">
          {{ busqueda ? `Nadie coincide con “${busqueda}”.` : 'Nadie en este filtro.' }}
        </p>

        <TransitionGroup v-else tag="ul" name="lista" class="lista mt-3 flex-1 divide-y divide-base-300 overflow-y-auto pr-1">
          <li v-for="c in lista" :key="c.cliente_id">
            <RouterLink :to="{ name: 'cliente', params: { id: c.cliente_id } }" class="fila-deudor">
              <span class="avatar-ini" :class="{ 'avatar-vencido': c.vencido }" aria-hidden="true">{{ iniciales(c.nombre) }}</span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p class="titulo min-w-0 max-w-full truncate text-lg font-extrabold sm:text-xl">{{ c.nombre }}</p>
                  <span v-if="c.vencido" class="badge badge-sm badge-error whitespace-nowrap">
                    Vencido · {{ c.dias_atraso }} {{ c.dias_atraso === 1 ? 'día' : 'días' }}
                  </span>
                  <span v-else-if="c.toca_hoy" class="badge badge-sm badge-accent whitespace-nowrap">Paga hoy</span>
                  <span v-if="c.sugerir_subir_nivel" class="badge badge-sm badge-outline whitespace-nowrap">¿Subir de nivel?</span>
                </div>
                <p class="mt-0.5 text-sm text-base-content/65">
                  {{ c.nivel_nombre }}
                  <template v-if="!c.vencido && !c.toca_hoy && c.saldo_centavos > 0"> · Paga el {{ fechaCorta(c.proxima_fecha_pago) }}</template>
                </p>
                <div class="uso mt-2" :title="`Lleva ${Math.round(uso(c))}% de su límite`">
                  <span :style="{ width: uso(c) + '%' }" :class="{ 'uso-alto': uso(c) >= 85 }"></span>
                </div>
              </div>
              <div class="shrink-0 text-right">
                <p v-if="c.saldo_centavos >= 0" class="titulo monto text-xl font-extrabold sm:text-2xl">{{ pesos(c.saldo_centavos) }}</p>
                <template v-else>
                  <p class="titulo monto text-xl font-extrabold text-success sm:text-2xl">{{ pesosAbs(c.saldo_centavos) }}</p>
                  <p class="text-xs font-semibold text-success">a favor</p>
                </template>
                <p class="text-xs text-base-content/55">de {{ pesos(c.limite_centavos) }}</p>
              </div>
            </RouterLink>
          </li>
        </TransitionGroup>
      </section>

      <!-- 6. Cobrar hoy -->
      <section class="t-lado flex flex-col rounded-box bg-portada-texto p-6 text-portada">
        <p class="etiqueta"><span class="cuadrito"></span>Cobrar hoy <span class="opacity-50">{{ cobrarHoy.length }}</span></p>
        <p class="mt-1 text-sm opacity-75">Les toca abonar. Mándales su recordatorio.</p>
        <p v-if="!cobrarHoy.length" class="mt-4 font-semibold">Hoy no le toca a nadie.</p>
        <TransitionGroup v-else tag="ul" name="lista" class="mt-3 flex-1 divide-y divide-portada/15 overflow-y-auto pr-1">
          <li v-for="c in cobrarHoy" :key="c.cliente_id" class="flex items-center gap-3 py-2.5">
            <RouterLink :to="{ name: 'cliente', params: { id: c.cliente_id } }" class="min-w-0 flex-1">
              <span class="block truncate text-lg font-bold">{{ c.nombre }}</span>
              <span class="monto text-sm opacity-75">{{ pesos(c.saldo_centavos) }}</span>
            </RouterLink>
            <a v-if="c.whatsapp_permitido" :href="wa(c)" target="_blank" rel="noopener" class="btn btn-success btn-sm">WhatsApp</a>
            <span v-else class="text-right text-xs font-semibold opacity-70">No recibe<br />mensajes</span>
          </li>
        </TransitionGroup>
      </section>

      <!-- 7. Vencidos -->
      <section class="t-lado flex flex-col rounded-box bg-base-100 p-6">
        <p class="etiqueta"><span class="cuadrito cuadrito-error"></span>Vencidos <span class="opacity-50">{{ vencidos.length }}</span></p>
        <p v-if="!vencidos.length" class="mt-4 font-semibold">Nadie va atrasado.</p>
        <TransitionGroup v-else tag="ul" name="lista" class="mt-3 flex-1 divide-y divide-base-300 overflow-y-auto pr-1">
          <li v-for="c in vencidosOrden" :key="c.cliente_id">
            <RouterLink :to="{ name: 'cliente', params: { id: c.cliente_id } }" class="flex items-center gap-3 py-2.5">
              <span class="dias">{{ c.dias_atraso }}<small>d</small></span>
              <span class="min-w-0 flex-1 truncate text-lg font-bold">{{ c.nombre }}</span>
              <span class="monto font-bold">{{ pesos(c.saldo_centavos) }}</span>
            </RouterLink>
          </li>
        </TransitionGroup>
      </section>
    </div>
  </div>
</template>

<style scoped>
.bento {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: minmax(0, 1fr);
}
@media (min-width: 768px) {
  .bento { grid-template-columns: repeat(12, minmax(0, 1fr)); }
  .t-total { grid-column: span 6; grid-row: span 2; }
  .t-acciones { grid-column: span 6; grid-row: span 2; }
  .t-lista { grid-column: span 8; grid-row: span 2; height: 44rem; }
  .t-lado { grid-column: span 4; max-height: 21.4rem; }
}
.t-total { display: flex; flex-direction: column; min-height: 22rem; }

.etiqueta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}
.cuadrito {
  width: 0.6rem;
  height: 0.6rem;
  background: var(--marca-secundario);
}
.cuadrito-error { background: var(--marca-error); }

.barra-mix {
  height: 8px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--marca-portada-texto) 25%, transparent);
  overflow: hidden;
}
.mix-vencido {
  display: block;
  height: 100%;
  background: var(--marca-secundario);
}

/* Acciones principales: la de cobrar arriba a todo lo ancho, fiar y alta debajo */
.t-acciones {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1.25fr 1fr;
}
.accion {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.9rem;
  padding: 1.5rem;
  border-radius: var(--marca-radio-caja);
  text-align: left;
  transition: transform 0.15s, background-color 0.15s;
}
.accion:hover { transform: translateY(-3px); }
.accion:focus-visible { outline: 3px solid var(--marca-secundario); outline-offset: 3px; }
.accion-texto { margin-top: auto; }
.accion-icono {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 999px;
}
.accion-icono svg { width: 1.5rem; height: 1.5rem; }
.accion-flecha {
  position: absolute;
  top: 1.25rem;
  right: 1.5rem;
  font-size: 2rem;
  font-weight: 800;
  line-height: 1;
}
.accion-cobrar {
  grid-column: span 2;
  background: var(--marca-secundario);
  color: var(--marca-secundario-texto);
}
.accion-cobrar .accion-icono { background: var(--marca-secundario-texto); color: var(--marca-secundario); }
.accion-fiar {
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
}
.accion-fiar .accion-icono { background: var(--marca-secundario); color: var(--marca-secundario-texto); }
.accion-alta {
  background: var(--marca-portada-texto);
  color: var(--marca-portada);
  border: 2px solid var(--marca-secundario);
}
.accion-alta .accion-icono { background: var(--marca-portada); color: var(--marca-portada-texto); }

.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  border: 2px solid var(--marca-borde);
  border-radius: 999px;
  padding: 0.35rem 0.9rem;
  font-size: 0.9rem;
  font-weight: 700;
  transition: border-color 0.15s;
}
.chip:hover { border-color: var(--marca-secundario); }
.chip-activo {
  background: var(--marca-portada);
  border-color: var(--marca-portada);
  color: var(--marca-portada-texto);
}
.chip-n { font-size: 0.75rem; opacity: 0.65; }

.fila-deudor {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem 0.5rem;
  border-radius: 0.75rem;
  transition: background-color 0.15s;
}
.fila-deudor:hover { background: color-mix(in oklab, var(--marca-portada-texto) 55%, transparent); }

.avatar-ini {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
  font-family: var(--marca-fuente-titulo);
  font-weight: 800;
}
.avatar-vencido { background: var(--marca-error); color: var(--marca-error-texto); }

.uso {
  height: 5px;
  max-width: 16rem;
  border-radius: 999px;
  background: var(--marca-borde);
  overflow: hidden;
}
.uso span { display: block; height: 100%; background: var(--marca-secundario); }
.uso .uso-alto { background: var(--marca-error); }

.dias {
  display: grid;
  place-items: center;
  min-width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.75rem;
  background: var(--marca-error);
  color: var(--marca-error-texto);
  font-family: var(--marca-fuente-titulo);
  font-weight: 800;
  font-size: 1.1rem;
}
.dias small { font-size: 0.65rem; margin-left: 1px; }

/* Celular: al final para que gane sobre las reglas base */
@media (max-width: 767px) {
  /* En celular la lista crece con la página: nada de scroll dentro de scroll */
  .lista { max-height: none; overflow: visible; }
  .fila-deudor { gap: 0.75rem; }
  .avatar-ini { width: 2.5rem; height: 2.5rem; font-size: 0.85rem; }
  /* Las tres acciones ya están en el dock de abajo */
  .bento > .t-acciones { display: none; }
  .t-total { min-height: 0; }
}
</style>
