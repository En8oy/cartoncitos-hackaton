// Carga de Google Maps (Maps JavaScript API) con @googlemaps/js-api-loader.
// Sin VITE_GOOGLE_MAPS_KEY no se carga nada: los componentes muestran solo
// el campo de texto y ocultan el mapa (contratos §10).
import { setOptions, importLibrary } from '@googlemaps/js-api-loader'
import { ref } from 'vue'
import type { RegionMapa } from '../types/dominio'

const llave = import.meta.env.VITE_GOOGLE_MAPS_KEY || ''

/** Hay llave de Google Maps configurada. */
export const mapasDisponible = !!llave

/** Map ID para AdvancedMarkerElement. */
export const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'

/** Se vuelve true si Google rechaza la llave (gm_authFailure) o la carga falla. */
export const fallaMapas = ref(false)

declare global {
  interface Window {
    gm_authFailure?: () => void
  }
}

export interface Bibliotecas {
  maps: google.maps.MapsLibrary
  marker: google.maps.MarkerLibrary
  places: google.maps.PlacesLibrary
}

let promesa: Promise<Bibliotecas> | null = null

/** Carga (una sola vez) las bibliotecas maps, marker y places. */
export function cargarMapas(): Promise<Bibliotecas> {
  if (!mapasDisponible) return Promise.reject(new Error('Google Maps no está configurado.'))
  if (!promesa) {
    setOptions({ key: llave, v: 'weekly', language: 'es', region: 'MX' })
    window.gm_authFailure = () => {
      fallaMapas.value = true
    }
    promesa = Promise.all([importLibrary('maps'), importLibrary('marker'), importLibrary('places')])
      .then(([maps, marker, places]) => ({ maps, marker, places }))
      .catch((e: unknown) => {
        fallaMapas.value = true
        promesa = null
        throw e
      })
  }
  return promesa
}

export interface Coordenadas {
  lat: number
  lng: number
}

export interface Region {
  nombre: string
  centro: Coordenadas
  zoom: number
}

/** Regiones del directorio DENUE (contratos §10). */
export const REGIONES: Record<RegionMapa, Region> = {
  parras: { nombre: 'Parras', centro: { lat: 25.44, lng: -102.18 }, zoom: 14 },
  cdmx: { nombre: 'CDMX', centro: { lat: 19.43, lng: -99.13 }, zoom: 12 },
}

/** Centro de México para el mini mapa cuando todavía no hay ubicación. */
export const CENTRO_MEXICO: Region = { nombre: 'México', centro: { lat: 23.6, lng: -102.5 }, zoom: 4 }

/** Liga de "Cómo llegar" en Google Maps. */
export function urlComoLlegar(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
}

// Silueta del pin (punta abajo al centro: coincide con el ancla por omisión
// del AdvancedMarkerElement). Los colores salen de las clases en estilos.css.
const SVG_PIN =
  '<svg viewBox="0 0 24 32" aria-hidden="true" focusable="false">' +
  '<path class="pin-cuerpo" d="M12 1C5.9 1 1 5.9 1 12c0 8.3 11 19 11 19s11-10.7 11-19C23 5.9 18.1 1 12 1z"/>' +
  '<circle class="pin-ojo" cx="12" cy="12" r="4.2"/></svg>'

/** Contenido DOM de un marcador: 'tienda' = pin terracota; 'directorio' = punto claro. */
export function crearPin(tipo: 'tienda' | 'directorio'): HTMLElement {
  const el = document.createElement('div')
  if (tipo === 'tienda') {
    el.className = 'pin-cartoncito'
    el.innerHTML = SVG_PIN
  } else {
    el.className = 'pin-directorio'
  }
  return el
}

/** Contenido DOM de un grupo de puntos del directorio. */
export function crearPinGrupo(cantidad: number): HTMLElement {
  const el = document.createElement('div')
  el.className = 'pin-grupo'
  const tam = Math.min(3.25, 2 + Math.log10(Math.max(1, cantidad)) * 0.5)
  el.style.width = el.style.height = `${tam}rem`
  el.textContent = cantidad >= 1000 ? `${Math.floor(cantidad / 1000)} mil` : String(cantidad)
  return el
}

// ---------------------------------------------------------------- Tiendas de Google Maps
// Se consultan en vivo (Places API New) y se muestran sobre el mapa de Google.
// No se guarda nada de su contenido; solo el place_id cuando alguien la reclama
// (contratos §11).

/** Negocio encontrado en Google Maps (contenido en vivo, nunca se guarda). */
export interface TiendaGoogle {
  id: string
  nombre: string
  direccion: string
  lat: number
  lng: number
}

const CAMPOS_TIENDA = ['id', 'displayName', 'formattedAddress', 'location']

/** Búsquedas que encuentran misceláneas y abarrotes en Google Maps. */
export const BUSQUEDAS_TIENDAS = ['miscelánea', 'tienda de abarrotes']

function aTienda(p: google.maps.places.Place): TiendaGoogle | null {
  const loc = p.location
  if (!p.id || !loc) return null
  return { id: p.id, nombre: p.displayName || 'Tienda sin nombre', direccion: p.formattedAddress || '', lat: loc.lat(), lng: loc.lng() }
}

/**
 * Busca tiendas en Google Maps dentro del rectángulo. Sin texto, corre las búsquedas
 * de misceláneas y abarrotes; con texto (el nombre que escribe el dueño), busca eso.
 * Google entrega hasta 20 por búsqueda: para ver más hay que acercar el mapa.
 */
export async function buscarTiendasGoogle(
  limites: google.maps.LatLngBounds | google.maps.LatLngBoundsLiteral,
  texto = '',
): Promise<TiendaGoogle[]> {
  const { places } = await cargarMapas()
  const consultas = texto.trim() ? [texto.trim()] : BUSQUEDAS_TIENDAS
  const respuestas = await Promise.all(
    consultas.map((textQuery) =>
      places.Place.searchByText({
        textQuery,
        fields: CAMPOS_TIENDA,
        locationRestriction: limites,
        maxResultCount: 20,
        language: 'es',
        region: 'mx',
      }),
    ),
  )
  const porId = new Map<string, TiendaGoogle>()
  for (const { places: lista } of respuestas) {
    for (const p of lista) {
      const t = aTienda(p)
      if (t) porId.set(t.id, t)
    }
  }
  return [...porId.values()]
}

/** Datos en vivo de un negocio de Google (para precargar el registro al reclamarlo). */
export async function tiendaGoogle(id: string): Promise<TiendaGoogle | null> {
  const { places } = await cargarMapas()
  const p = new places.Place({ id, requestedLanguage: 'es', requestedRegion: 'mx' })
  await p.fetchFields({ fields: CAMPOS_TIENDA })
  return aTienda(p)
}

/** Región de Cartoncito según la ubicación (para los contadores). */
export function regionDe(lat: number, lng: number): RegionMapa | 'otra' {
  if (Math.abs(lat - 25.44) < 0.3 && Math.abs(lng + 102.18) < 0.3) return 'parras'
  if (Math.abs(lat - 19.36) < 0.35 && Math.abs(lng + 99.15) < 0.35) return 'cdmx'
  return 'otra'
}
