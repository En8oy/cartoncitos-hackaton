<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { MarkerClusterer } from '@googlemaps/markerclusterer'
import { marca } from '../config/marca'
import { mapaResumen, mapaPuntos, googleReclamadas, LIMITE_PUNTOS } from '../lib/api'
import {
  mapasDisponible, fallaMapas, cargarMapas, crearPin, crearPinGrupo, mapId, urlComoLlegar, REGIONES,
  buscarTiendasGoogle, type Bibliotecas, type TiendaGoogle,
} from '../lib/mapas'
import type { PuntoMapa, RegionMapa, ResumenMapa } from '../types/dominio'
import Aviso from '../componentes/Aviso.vue'

// Mapa público para invitar tiendas (contratos §10 y §11):
// - pines terracota: tiendas que usan Cartoncito y aceptaron salir en el mapa;
// - puntos claros: misceláneas y abarrotes que Google Maps encuentra EN VIVO en la
//   zona visible. Su dueño puede reclamarlas ("Es mi tienda"). De Google solo se
//   guarda el place_id cuando alguien la reclama.
// - puntos agrupados: directorio DENUE del INEGI, si se importó.
const route = useRoute()
const fmt = new Intl.NumberFormat('es-MX')

// ---- Contadores ----
const resumen = ref<ResumenMapa | null>(null)
const errorResumen = ref('')
async function cargarResumen() {
  errorResumen.value = ''
  try {
    resumen.value = await mapaResumen()
  } catch (e) {
    errorResumen.value = e instanceof Error ? e.message : String(e)
  }
}
const textoTiendas = computed(() => (resumen.value?.registradas === 1 ? `tienda usa ${marca.nombre}` : `tiendas usan ${marca.nombre}`))
const totalGoogle = computed(() => (resumen.value?.google ?? []).reduce((s, r) => s + r.total, 0))
// El total global solo sirve cuando el job ya corrió; antes, el conteo de la zona.
const usarTotalGoogle = computed(() => totalGoogle.value > resultados.value.length)
const totalDirectorio = computed(() => (resumen.value?.directorio ?? []).reduce((s, r) => s + r.total, 0))
const fuenteDirectorio = computed(() => resumen.value?.fuente || 'INEGI, DENUE')

// ---- Mapa ----
type ResultadoGoogle = TiendaGoogle & { tipo: 'google'; reclamada: boolean }
type Punto = (PuntoMapa & { reclamada?: undefined }) | ResultadoGoogle

const conMapa = computed(() => mapasDisponible && !fallaMapas.value)
const region = ref<RegionMapa>(route.query.region === 'cdmx' ? 'cdmx' : 'parras')
const contenedor = ref<HTMLElement | null>(null)
const mapaListo = ref(false)
const seleccion = ref<Punto | null>(null)
const tituloFicha = ref<HTMLElement | null>(null)

let libs: Bibliotecas | null = null
let mapa: google.maps.Map | null = null
let grupos: MarkerClusterer | null = null
let temporizador: ReturnType<typeof setTimeout> | undefined

const clave = (p: Punto) => `${p.tipo}:${p.id}`
const marcadores = new Map<string, { marcador: google.maps.marker.AdvancedMarkerElement; punto: Punto }>()

async function iniciarMapa() {
  if (!conMapa.value) return
  try {
    libs = await cargarMapas()
  } catch {
    return // fallaMapas queda en true y se muestra el mensaje
  }
  if (!contenedor.value) return
  const r = REGIONES[region.value]
  mapa = new libs.maps.Map(contenedor.value, {
    center: r.centro,
    zoom: r.zoom,
    minZoom: 4,
    mapId,
    clickableIcons: false,
    disableDefaultUI: true,
    zoomControl: true,
    gestureHandling: 'greedy',
  })
  const l = libs
  grupos = new MarkerClusterer({
    map: mapa,
    renderer: {
      render: ({ count, position }) =>
        new l.marker.AdvancedMarkerElement({
          position,
          content: crearPinGrupo(count),
          title: `${fmt.format(count)} misceláneas del directorio. Toca para acercar.`,
          zIndex: 1,
        }),
    },
  })
  mapa.addListener('idle', alDetenerse)
  mapa.addListener('dragstart', () => (zonaMovida.value = true))
  mapa.addListener('zoom_changed', () => {
    if (yaBusco.value) zonaMovida.value = true
  })
  mapa.addListener('click', cerrarFicha)
  mapaListo.value = true
}

// ---- Tiendas de Cartoncito (y DENUE) dentro del rectángulo: se recargan al mover ----
const errorPuntos = ref('')
const hayMasDirectorio = ref(false)
let pedidoPuntos = 0

function alDetenerse() {
  clearTimeout(temporizador)
  temporizador = setTimeout(() => {
    cargarPuntos()
    if (!yaBusco.value) buscarZona()
  }, 300)
}

async function cargarPuntos() {
  const b = mapa?.getBounds()
  if (!b) return
  const ne = b.getNorthEast()
  const so = b.getSouthWest()
  const n = ++pedidoPuntos
  try {
    const puntos = await mapaPuntos({ min_lat: so.lat(), min_lng: so.lng(), max_lat: ne.lat(), max_lng: ne.lng() })
    if (n !== pedidoPuntos) return
    errorPuntos.value = ''
    pintar(puntos, ['cartoncito', 'directorio'])
    hayMasDirectorio.value = puntos.filter((p) => p.tipo === 'directorio').length >= LIMITE_PUNTOS
  } catch (e) {
    if (n === pedidoPuntos) errorPuntos.value = e instanceof Error ? e.message : String(e)
  }
}

// ---- Tiendas de Google Maps en la zona (en vivo, solo cuando se pide) ----
const resultados = ref<ResultadoGoogle[]>([])
const buscando = ref(false)
const errorBusqueda = ref('')
const texto = ref('')
const textoBuscado = ref('')
const zonaMovida = ref(false)
const yaBusco = ref(false)
let pedidoBusqueda = 0

async function buscarZona() {
  const b = mapa?.getBounds()
  if (!b) return
  yaBusco.value = true
  zonaMovida.value = false
  const n = ++pedidoBusqueda
  buscando.value = true
  errorBusqueda.value = ''
  try {
    const encontradas = await buscarTiendasGoogle(b, texto.value)
    const reclamadas = await googleReclamadas(encontradas.map((t) => t.id)).catch(() => new Set<string>())
    if (n !== pedidoBusqueda) return
    textoBuscado.value = texto.value.trim()
    resultados.value = encontradas
      .map((t) => ({ ...t, tipo: 'google' as const, reclamada: reclamadas.has(t.id) }))
      .sort((a, z) => Number(z.reclamada) - Number(a.reclamada) || a.nombre.localeCompare(z.nombre, 'es'))
    pintar(resultados.value, ['google'])
  } catch {
    if (n === pedidoBusqueda) errorBusqueda.value = 'No se pudo buscar en Google Maps.'
  } finally {
    if (n === pedidoBusqueda) buscando.value = false
  }
}

function crearMarcador(p: Punto): google.maps.marker.AdvancedMarkerElement {
  const esTienda = p.tipo === 'cartoncito' || (p.tipo === 'google' && p.reclamada)
  const m = new libs!.marker.AdvancedMarkerElement({
    position: { lat: p.lat, lng: p.lng },
    content: crearPin(esTienda ? 'tienda' : 'directorio'),
    title: esTienda ? `${p.nombre}, usa ${marca.nombre}` : `${p.nombre}. Toca para ver si es tu tienda.`,
    gmpClickable: true,
    zIndex: esTienda ? 1000 : p.tipo === 'google' ? 500 : 2,
  })
  m.addEventListener('gmp-click', () => abrirFicha(p))
  return m
}

// Agrega lo nuevo y quita lo que ya no está, solo de los tipos indicados.
function pintar(puntos: Punto[], tipos: Punto['tipo'][]) {
  if (!mapa || !grupos) return
  const vigentes = new Set<string>()
  const agregar: google.maps.marker.AdvancedMarkerElement[] = []
  const quitar: google.maps.marker.AdvancedMarkerElement[] = []
  for (const p of puntos) {
    const k = clave(p)
    vigentes.add(k)
    if (marcadores.has(k)) continue
    const marcador = crearMarcador(p)
    marcadores.set(k, { marcador, punto: p })
    if (p.tipo === 'directorio') agregar.push(marcador)
    else marcador.map = mapa
  }
  const elegido = seleccion.value ? clave(seleccion.value) : ''
  for (const [k, { marcador, punto }] of marcadores) {
    if (!tipos.includes(punto.tipo) || vigentes.has(k) || k === elegido) continue
    if (punto.tipo === 'directorio') quitar.push(marcador)
    else marcador.map = null
    marcadores.delete(k)
  }
  if (quitar.length) grupos.removeMarkers(quitar, true)
  if (agregar.length) grupos.addMarkers(agregar, true)
  if (quitar.length || agregar.length) grupos.render()
}

function marcarActivo(p: Punto | null, activo: boolean) {
  if (!p) return
  const el = marcadores.get(clave(p))?.marcador.content
  if (el instanceof HTMLElement) el.classList.toggle('pin-activo', activo)
}

async function abrirFicha(p: Punto, centrar = false) {
  marcarActivo(seleccion.value, false)
  seleccion.value = p
  marcarActivo(p, true)
  if (centrar) mapa?.panTo({ lat: p.lat, lng: p.lng })
  await nextTick()
  tituloFicha.value?.focus()
}

function cerrarFicha() {
  marcarActivo(seleccion.value, false)
  seleccion.value = null
}

function irARegion(r: RegionMapa) {
  region.value = r
  cerrarFicha()
  if (!mapa) return
  yaBusco.value = false // al llegar, busca solo
  mapa.setZoom(REGIONES[r].zoom)
  mapa.panTo(REGIONES[r].centro)
}

function limpiarTexto() {
  texto.value = ''
  buscarZona()
}

function alTeclear(e: KeyboardEvent) {
  if (e.key === 'Escape' && seleccion.value) cerrarFicha()
}

onMounted(() => {
  cargarResumen()
  iniciarMapa()
  window.addEventListener('keydown', alTeclear)
})
onBeforeUnmount(() => {
  clearTimeout(temporizador)
  window.removeEventListener('keydown', alTeclear)
  grupos?.setMap(null)
  for (const { marcador } of marcadores.values()) marcador.map = null
  marcadores.clear()
})

const regiones = Object.entries(REGIONES) as Array<[RegionMapa, (typeof REGIONES)[RegionMapa]]>
const etiquetaTipo: Record<Punto['tipo'], string> = {
  cartoncito: `Usa ${marca.nombre}`,
  google: 'En Google Maps',
  directorio: 'Directorio INEGI',
}
</script>

<template>
  <div class="flex h-dvh flex-col overflow-hidden bg-portada text-portada-texto">
    <nav class="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
      <RouterLink to="/" class="titulo-cartel text-2xl lowercase">{{ marca.nombre }}<span class="text-secondary">.</span></RouterLink>
      <RouterLink :to="{ name: 'registro' }" class="btn btn-sm btn-secondary">Registrar tienda</RouterLink>
    </nav>

    <div class="relative flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
      <!-- Columna: contadores, llamado, ficha y resultados -->
      <aside class="flex flex-col gap-3 px-4 pb-3 md:gap-4 md:overflow-y-auto md:px-6 md:pb-6 md:[&>*]:shrink-0">
        <h1 class="titulo-cartel sr-only text-4xl md:not-sr-only lg:text-5xl">¿Tu tienda está en el mapa?</h1>

        <Aviso :texto="errorResumen" :reintentar="cargarResumen" />

        <dl class="grid grid-cols-2 gap-2 md:gap-3" :aria-busy="!resumen && !errorResumen">
          <div class="contador rounded-box border-2 border-secondary p-3">
            <dt class="flex items-start gap-2 text-xs font-semibold leading-tight">
              <span class="leyenda-pin" aria-hidden="true"></span>
              {{ textoTiendas }}
            </dt>
            <dd class="titulo-cartel monto order-first text-3xl md:text-4xl">{{ resumen ? fmt.format(resumen.registradas) : '—' }}</dd>
          </div>
          <div class="contador rounded-box border-2 border-portada-texto/30 p-3">
            <dt class="flex items-start gap-2 text-xs font-semibold leading-tight">
              <span class="leyenda-punto" aria-hidden="true"></span>
              <template v-if="usarTotalGoogle">tiendas encontradas en Google Maps en Parras y CDMX</template>
              <template v-else>{{ resultados.length === 1 ? 'tienda' : 'tiendas' }} de Google Maps en esta zona</template>
            </dt>
            <dd class="titulo-cartel monto order-first text-3xl md:text-4xl">
              {{ usarTotalGoogle ? fmt.format(totalGoogle) : yaBusco && !buscando ? fmt.format(resultados.length) : '—' }}
            </dd>
          </div>
        </dl>
        <p v-if="totalDirectorio > 0" class="-mt-1 text-xs opacity-70">
          Además, {{ fmt.format(totalDirectorio) }} misceláneas en el directorio del {{ fuenteDirectorio }}.
        </p>

        <!-- Llamado a reclamar o registrar: el motivo de esta página -->
        <section class="rounded-box bg-secondary p-4 text-secondary-content" aria-labelledby="cta-titulo">
          <h2 id="cta-titulo" class="titulo text-lg font-extrabold leading-tight md:text-xl">¿Ves tu tienda? Reclámala.</h2>
          <p class="mt-1 hidden text-sm sm:block">
            Búscala en el mapa, tócala y elige "Es mi tienda". Llevas el fiado de tus clientes en {{ marca.nombre }} y recibes sus abonos con CoDi.
          </p>
          <RouterLink :to="{ name: 'registro' }" class="btn btn-primary btn-sm mt-3 min-h-11 w-full">No la encuentro: registrarla nueva</RouterLink>
        </section>

        <!-- Ficha del punto: hoja abajo en celular, tarjeta en la columna en escritorio -->
        <section
          v-if="seleccion"
          class="ficha fixed inset-x-0 bottom-0 z-30 rounded-t-box bg-base-100 p-5 text-base-content md:static md:z-auto md:rounded-box"
          aria-labelledby="ficha-titulo"
        >
          <span class="mx-auto -mt-2 mb-3 block h-1 w-10 rounded-full bg-base-300 md:hidden" aria-hidden="true"></span>
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <span
                class="inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider"
                :class="seleccion.tipo === 'cartoncito' || seleccion.reclamada ? 'bg-secondary text-secondary-content' : 'border-2 border-base-300'"
              >{{ seleccion.reclamada ? `Usa ${marca.nombre}` : etiquetaTipo[seleccion.tipo] }}</span>
              <h2 id="ficha-titulo" ref="tituloFicha" tabindex="-1" class="titulo mt-2 text-2xl font-extrabold leading-tight outline-none">{{ seleccion.nombre }}</h2>
            </div>
            <button type="button" class="btn btn-ghost btn-circle size-11 shrink-0" aria-label="Cerrar ficha" @click="cerrarFicha">
              <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <p class="mt-2 text-sm opacity-80">{{ seleccion.direccion || 'Sin dirección registrada' }}</p>
          <div class="mt-4 flex flex-col gap-2">
            <RouterLink
              v-if="seleccion.tipo === 'google' && !seleccion.reclamada"
              :to="{ name: 'registro', query: { google: seleccion.id } }"
              class="btn btn-secondary h-auto min-h-11 py-2 leading-tight"
            >Es mi tienda: reclamarla</RouterLink>
            <RouterLink
              v-else-if="seleccion.tipo === 'directorio'"
              :to="{ name: 'registro', query: { directorio: seleccion.id } }"
              class="btn btn-secondary h-auto min-h-11 py-2 leading-tight"
            >Es mi tienda: activarla</RouterLink>
            <a :href="urlComoLlegar(seleccion.lat, seleccion.lng)" target="_blank" rel="noopener" class="btn btn-outline min-h-11">Cómo llegar</a>
          </div>
          <p v-if="seleccion.tipo === 'google'" class="mt-3 text-xs opacity-60">Datos de Google Maps</p>
          <p v-else-if="seleccion.tipo === 'directorio'" class="mt-3 text-xs opacity-60">Fuente: {{ fuenteDirectorio }}</p>
        </section>

        <!-- Resultados de la zona (escritorio; en celular se tocan en el mapa) -->
        <section v-if="conMapa && resultados.length" class="hidden md:block" aria-labelledby="resultados-titulo">
          <h2 id="resultados-titulo" class="mb-2 text-sm font-bold">
            {{ textoBuscado ? `Resultados para "${textoBuscado}"` : 'Tiendas en esta zona' }}
          </h2>
          <ul class="flex flex-col gap-2">
            <li v-for="t in resultados" :key="t.id">
              <button
                type="button"
                class="resultado flex w-full items-center gap-3 rounded-box p-3 text-left"
                :class="{ 'resultado-activo': seleccion?.id === t.id }"
                @click="abrirFicha(t, true)"
              >
                <span :class="t.reclamada ? 'leyenda-pin' : 'leyenda-punto'" aria-hidden="true"></span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-bold">{{ t.nombre }}</span>
                  <span class="block truncate text-xs opacity-70">{{ t.direccion }}</span>
                </span>
                <span v-if="t.reclamada" class="shrink-0 text-xs font-bold text-secondary">Usa {{ marca.nombre }}</span>
              </button>
            </li>
          </ul>
          <p class="mt-2 text-xs opacity-60">Datos de Google Maps</p>
        </section>
      </aside>

      <!-- Mapa -->
      <main class="relative min-h-0 flex-1 overflow-hidden bg-base-200 text-base-content md:rounded-tl-box">
        <template v-if="conMapa">
          <div ref="contenedor" class="absolute inset-0" role="region" aria-label="Mapa de tiendas"></div>

          <div class="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-start gap-2">
            <form class="pointer-events-auto flex w-full max-w-md gap-2" role="search" @submit.prevent="buscarZona">
              <label class="input flex min-h-11 flex-1 items-center gap-2 border-2 border-portada bg-base-100">
                <svg viewBox="0 0 24 24" class="size-5 shrink-0 opacity-60" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                <span class="sr-only">Nombre de tu tienda</span>
                <input v-model="texto" type="search" class="grow" placeholder="Busca tu tienda por nombre" autocomplete="off" enterkeyhint="search" />
              </label>
              <button v-if="textoBuscado" type="button" class="btn btn-ghost min-h-11 bg-base-100" @click="limpiarTexto">Ver todas</button>
              <button type="submit" class="btn btn-primary min-h-11" :disabled="buscando">Buscar</button>
            </form>
            <div class="pointer-events-auto flex rounded-full border-2 border-portada bg-base-100 p-1" role="group" aria-label="Región">
              <button
                v-for="[clave_, r] in regiones"
                :key="clave_"
                type="button"
                class="region"
                :class="{ 'region-activa': region === clave_ }"
                :aria-pressed="region === clave_"
                @click="irARegion(clave_)"
              >{{ r.nombre }}</button>
            </div>
            <p v-if="hayMasDirectorio" class="rounded-full border-2 border-portada bg-base-100 px-3 py-1.5 text-sm font-semibold" role="status">
              Acerca el mapa para ver todas.
            </p>
            <p v-if="errorPuntos || errorBusqueda" class="pointer-events-auto flex items-center gap-2 rounded-full border-2 border-error bg-base-100 py-1 pl-3 pr-1 text-sm font-semibold" role="alert">
              {{ errorBusqueda || errorPuntos }}
              <button type="button" class="btn btn-ghost btn-sm min-h-11" @click="errorBusqueda ? buscarZona() : cargarPuntos()">Reintentar</button>
            </p>
          </div>

          <div class="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center">
            <span v-if="buscando" class="loading loading-spinner" aria-label="Buscando tiendas"></span>
            <button v-else-if="zonaMovida && mapaListo" type="button" class="btn btn-primary pointer-events-auto min-h-11 shadow-lg" @click="buscarZona">
              Buscar tiendas en esta zona
            </button>
          </div>
        </template>

        <div v-else class="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
          <p class="titulo text-xl font-extrabold">El mapa no está disponible en este momento.</p>
          <p class="max-w-sm text-sm opacity-70">Mientras tanto, puedes registrar tu tienda directamente.</p>
          <RouterLink :to="{ name: 'registro' }" class="btn btn-secondary">Registrar mi tienda</RouterLink>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.contador {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

/* Muestras de la leyenda: las mismas formas que en el mapa */
.leyenda-pin {
  flex-shrink: 0;
  width: 0.8rem;
  height: 0.8rem;
  margin-top: 0.1rem;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  background: var(--marca-secundario);
}
.leyenda-punto {
  flex-shrink: 0;
  width: 0.7rem;
  height: 0.7rem;
  margin-top: 0.15rem;
  border-radius: 999px;
  background: var(--marca-portada-texto);
}

.region {
  min-height: 2.75rem;
  min-width: 4.5rem;
  padding: 0 1rem;
  border-radius: 999px;
  font-weight: 800;
  color: var(--marca-tinta);
}
.region:focus-visible {
  outline: 2px solid var(--marca-secundario);
  outline-offset: 2px;
}
.region-activa {
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
}

.resultado {
  min-height: 2.75rem;
  border: 2px solid color-mix(in oklab, var(--marca-portada-texto) 25%, transparent);
  transition: border-color 150ms ease;
}
.resultado:hover,
.resultado-activo {
  border-color: var(--marca-secundario);
}
.resultado:focus-visible {
  outline: 2px solid var(--marca-secundario);
  outline-offset: 2px;
}

.ficha {
  padding-bottom: max(1.25rem, env(safe-area-inset-bottom));
  border-top: 2px solid var(--marca-portada);
  max-height: 70dvh;
  overflow-y: auto;
}
@media (min-width: 768px) {
  .ficha {
    border: 0;
    max-height: none;
  }
}
</style>
