<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, useId } from 'vue'
import CampoMarca from './CampoMarca.vue'
import { mapasDisponible, fallaMapas, cargarMapas, crearPin, mapId, type Bibliotecas } from '../lib/mapas'
import type { Ubicacion } from '../types/dominio'

// Dirección con autocompletado de Google Places (API nueva:
// AutocompleteSuggestion, pintada sobre nuestro campo estilo cartel) y un mini
// mapa con el pin arrastrable. Tocar el mapa también mueve el pin (alternativa
// a arrastrar). Sin llave de Maps, o si Google falla, es un CampoMarca normal.
const props = withDefaults(
  defineProps<{
    etiqueta?: string
    opcional?: boolean
    placeholder?: string
    ayuda?: string
  }>(),
  { etiqueta: 'Dirección', opcional: false, placeholder: 'Calle, número y colonia', ayuda: '' },
)
const modelo = defineModel<Ubicacion>({ required: true })

const conGoogle = computed(() => mapasDisponible && !fallaMapas.value)
const idLista = useId()
const tieneCoords = computed(() => modelo.value.lat != null && modelo.value.lng != null)

// ---- Texto y sugerencias ----
interface Sugerencia {
  id: string
  principal: string
  secundario: string
  prediccion: google.maps.places.PlacePrediction
}

let libs: Bibliotecas | null = null
let token: google.maps.places.AutocompleteSessionToken | null = null
let temporizador: ReturnType<typeof setTimeout> | undefined
let consultaN = 0

const sugerencias = ref<Sugerencia[]>([])
const abierta = ref(false)
const activa = ref(-1)
const enfocado = ref(false)
const eligiendo = ref(false)

const texto = computed({
  get: () => modelo.value.direccion,
  set: (v: string) => {
    // Si se edita a mano, ya no es la dirección de Google: se suelta el place_id
    // (el pin se queda; se puede seguir ajustando).
    modelo.value = { ...modelo.value, direccion: v, place_id: null }
    programarBusqueda(v)
  },
})

function programarBusqueda(q: string) {
  clearTimeout(temporizador)
  if (!libs || !conGoogle.value || q.trim().length < 3) {
    consultaN++
    sugerencias.value = []
    abierta.value = false
    return
  }
  temporizador = setTimeout(() => buscar(q.trim()), 250)
}

async function buscar(q: string) {
  if (!libs) return
  const n = ++consultaN
  token ??= new libs.places.AutocompleteSessionToken()
  try {
    const { suggestions } = await libs.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: q,
      includedRegionCodes: ['mx'],
      language: 'es',
      region: 'mx',
      sessionToken: token,
    })
    if (n !== consultaN) return
    sugerencias.value = suggestions
      .flatMap((s) => (s.placePrediction ? [s.placePrediction] : []))
      .slice(0, 5)
      .map((p) => ({
        id: p.placeId,
        principal: p.mainText?.text ?? p.text.text,
        secundario: p.secondaryText?.text ?? '',
        prediccion: p,
      }))
    activa.value = -1
    abierta.value = enfocado.value && sugerencias.value.length > 0
  } catch {
    // Sin sugerencias se puede seguir escribiendo a mano.
    if (n === consultaN) sugerencias.value = []
    abierta.value = false
  }
}

function cerrar() {
  abierta.value = false
  activa.value = -1
}

async function elegir(s: Sugerencia) {
  cerrar()
  clearTimeout(temporizador)
  consultaN++
  const textoSugerido = s.secundario ? `${s.principal}, ${s.secundario}` : s.principal
  modelo.value = { ...modelo.value, direccion: textoSugerido, place_id: null }
  eligiendo.value = true
  try {
    const lugar = s.prediccion.toPlace()
    await lugar.fetchFields({ fields: ['formattedAddress', 'location', 'id'] })
    modelo.value = {
      direccion: lugar.formattedAddress || textoSugerido,
      lat: lugar.location?.lat() ?? modelo.value.lat,
      lng: lugar.location?.lng() ?? modelo.value.lng,
      place_id: lugar.id || s.id,
    }
  } catch {
    // Se queda el texto sugerido como dirección manual.
  } finally {
    token = null // la sesión de autocompletado termina al pedir los detalles
    eligiendo.value = false
  }
}

function alTeclear(e: KeyboardEvent) {
  if (!abierta.value || !sugerencias.value.length) {
    if (e.key === 'ArrowDown' && sugerencias.value.length) {
      abierta.value = true
      e.preventDefault()
    }
    return
  }
  const total = sugerencias.value.length
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activa.value = (activa.value + 1) % total
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activa.value = activa.value <= 0 ? total - 1 : activa.value - 1
  } else if (e.key === 'Enter' && activa.value >= 0) {
    e.preventDefault()
    elegir(sugerencias.value[activa.value])
  } else if (e.key === 'Escape') {
    e.preventDefault()
    cerrar()
  }
}

function alEnfocar() {
  enfocado.value = true
  if (sugerencias.value.length) abierta.value = true
}
function alSalir() {
  enfocado.value = false
  cerrar()
}

const idActiva = computed(() => (activa.value >= 0 ? `${idLista}-${activa.value}` : undefined))

// ---- Mini mapa ----
const contenedorMapa = ref<HTMLElement | null>(null)
const mapaListo = ref(false)
let mapa: google.maps.Map | null = null
let pin: google.maps.marker.AdvancedMarkerElement | null = null

function latLngDe(p: google.maps.marker.AdvancedMarkerElement['position']): { lat: number; lng: number } | null {
  if (!p) return null
  if (p instanceof google.maps.LatLng) return { lat: p.lat(), lng: p.lng() }
  return { lat: p.lat, lng: p.lng }
}

function ponerPin(lat: number, lng: number) {
  modelo.value = { ...modelo.value, lat, lng }
}

function crearMapa() {
  if (!libs || !contenedorMapa.value || !tieneCoords.value) return
  const centro = { lat: modelo.value.lat!, lng: modelo.value.lng! }
  mapa = new libs.maps.Map(contenedorMapa.value, {
    center: centro,
    zoom: 17,
    mapId,
    clickableIcons: false,
    disableDefaultUI: true,
    zoomControl: true,
    gestureHandling: 'cooperative',
  })
  pin = new libs.marker.AdvancedMarkerElement({
    map: mapa,
    position: centro,
    gmpDraggable: true,
    content: crearPin('tienda'),
    title: 'Ubicación de tu tienda. Arrástralo para ajustarla.',
  })
  pin.addListener('dragend', () => {
    const p = latLngDe(pin!.position)
    if (p) ponerPin(p.lat, p.lng)
  })
  mapa.addListener('click', (e: google.maps.MapMouseEvent) => {
    if (e.latLng) ponerPin(e.latLng.lat(), e.latLng.lng())
  })
  mapaListo.value = true
}

// Mantiene el pin y el centro en sincronía con el v-model (precarga, selección).
watch(
  () => [modelo.value.lat, modelo.value.lng, conGoogle.value] as const,
  async () => {
    if (!libs || !conGoogle.value) return
    if (!tieneCoords.value) {
      mapa = null
      pin = null
      mapaListo.value = false
      return
    }
    await nextTick()
    if (!mapa) return crearMapa()
    const destino = { lat: modelo.value.lat!, lng: modelo.value.lng! }
    const actual = latLngDe(pin?.position ?? null)
    if (!actual || actual.lat !== destino.lat || actual.lng !== destino.lng) {
      if (pin) pin.position = destino
      mapa.panTo(destino)
    }
  },
  { flush: 'post' },
)

function quitarUbicacion() {
  modelo.value = { ...modelo.value, lat: null, lng: null }
}

onMounted(() => {
  if (!mapasDisponible) return
  cargarMapas()
    .then((l) => {
      libs = l
      if (tieneCoords.value) nextTick(crearMapa)
    })
    .catch(() => {
      /* fallaMapas ya quedó en true: se ve el campo normal */
    })
})
onBeforeUnmount(() => clearTimeout(temporizador))
</script>

<template>
  <div class="flex flex-col gap-3">
    <CampoMarca
      v-if="!conGoogle"
      v-model="texto"
      :etiqueta="props.etiqueta"
      :opcional="props.opcional"
      :placeholder="props.placeholder"
      :ayuda="props.ayuda"
      autocomplete="street-address"
    />

    <template v-else>
      <div class="relative z-20">
        <CampoMarca
          v-model="texto"
          :etiqueta="props.etiqueta"
          :opcional="props.opcional"
          :placeholder="props.placeholder"
          :ayuda="props.ayuda"
          autocomplete="off"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="abierta"
          :aria-controls="idLista"
          :aria-activedescendant="idActiva"
          :aria-busy="eligiendo"
          @keydown="alTeclear"
          @focus="alEnfocar"
          @blur="alSalir"
        />
        <div v-show="abierta" class="lista-sugerencias absolute inset-x-0 top-full mt-2 overflow-hidden rounded-box border border-base-300 bg-tarjeta text-tinta">
          <ul :id="idLista" role="listbox" :aria-label="`Sugerencias de ${props.etiqueta.toLowerCase()}`">
            <li
              v-for="(s, i) in sugerencias"
              :id="`${idLista}-${i}`"
              :key="s.id"
              role="option"
              :aria-selected="i === activa"
              class="sugerencia"
              :class="{ 'sugerencia-activa': i === activa }"
              @mousedown.prevent
              @click="elegir(s)"
              @mouseenter="activa = i"
            >
              <span class="block truncate font-bold">{{ s.principal }}</span>
              <span v-if="s.secundario" class="block truncate text-sm opacity-70">{{ s.secundario }}</span>
            </li>
          </ul>
          <p class="border-t border-base-300 px-4 py-1.5 text-right text-xs opacity-60">Sugerencias de Google</p>
        </div>
      </div>

      <div v-if="tieneCoords" class="flex flex-col gap-2">
        <div
          ref="contenedorMapa"
          class="mini-mapa h-48 w-full overflow-hidden rounded-box border border-base-300 bg-base-200"
          role="region"
          aria-label="Mapa con la ubicación de tu tienda"
        ></div>
        <div class="flex flex-wrap items-center justify-between gap-x-3 text-sm">
          <p class="opacity-70">Arrastra el pin o toca el mapa para ajustar la ubicación.</p>
          <button type="button" class="btn btn-ghost btn-sm min-h-11 px-2 underline" @click="quitarUbicacion">Quitar ubicación</button>
        </div>
      </div>
      <p v-else class="text-sm opacity-70">Elige una sugerencia para marcar tu tienda en el mapa.</p>
    </template>
  </div>
</template>

<style scoped>
.mini-mapa {
  isolation: isolate;
}
.sugerencia {
  display: flex;
  min-height: 2.75rem;
  flex-direction: column;
  justify-content: center;
  padding: 0.5rem 1rem 0.5rem 0.75rem;
  border-left: 4px solid transparent;
  cursor: pointer;
}
.sugerencia + .sugerencia {
  border-top: 1px solid var(--marca-borde);
}
.sugerencia-activa {
  background: var(--marca-superficie);
  border-left-color: var(--marca-secundario);
}
</style>
