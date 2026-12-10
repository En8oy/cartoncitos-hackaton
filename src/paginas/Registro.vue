<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute, RouterLink } from 'vue-router'
import { useSesion } from '../stores/sesion'
import { aE164 } from '../lib/telefono'
import { directorioFicha, vincularDirectorio, googleReclamadas, reclamarGoogle } from '../lib/api'
import { mapasDisponible, tiendaGoogle, regionDe, type TiendaGoogle } from '../lib/mapas'
import type { FichaDirectorio, Ubicacion } from '../types/dominio'
import { marca } from '../config/marca'
import Aviso from '../componentes/Aviso.vue'
import PaginaMarca from '../componentes/PaginaMarca.vue'
import CampoMarca from '../componentes/CampoMarca.vue'
import CampoDireccion from '../componentes/CampoDireccion.vue'

interface Punto {
  t: string
  d: string
}

const puntos: Punto[] = [
  { t: 'Crea tu tienda', d: 'Correo, contraseña y el nombre de tu negocio.' },
  { t: 'Da de alta clientes', d: 'Nombre, teléfono y nivel de fiado.' },
  { t: 'Cobra con CoDi', d: 'Un QR y el saldo baja solo.' },
]

const sesion = useSesion()
const router = useRouter()
const route = useRoute()

const conSesion = computed(() => !!sesion.usuario)
const correo = ref('')
const contrasena = ref('')
const nombre = ref('')
const telefono = ref('')
const ubicacion = ref<Ubicacion>({ direccion: '', lat: null, lng: null, place_id: null })
const mostrarEnMapa = ref(false)
const error = ref('')
const ocupado = ref(false)

// Invitación desde el mapa: /registro?directorio=<id> precarga la miscelánea del DENUE.
const ficha = ref<FichaDirectorio | null>(null)
const avisoDirectorio = ref('')
// Reclamo desde el mapa: /registro?google=<place_id>. Nombre y dirección se piden
// en vivo a Google (no se guardan); al registrarse se guarda solo el place_id.
const negocioGoogle = ref<TiendaGoogle | null>(null)
onMounted(async () => {
  const id = route.query.google
  if (typeof id !== 'string' || !id || !mapasDisponible) return
  try {
    const [t, reclamadas] = await Promise.all([tiendaGoogle(id), googleReclamadas([id]).catch(() => new Set<string>())])
    if (!t) return
    if (reclamadas.has(id)) {
      avisoDirectorio.value = `Esa tienda de Google Maps ya fue reclamada en ${marca.nombre}.`
      return
    }
    negocioGoogle.value = t
    if (!nombre.value.trim()) nombre.value = t.nombre
    if (!ubicacion.value.direccion.trim()) {
      ubicacion.value = { direccion: t.direccion, lat: t.lat, lng: t.lng, place_id: t.id }
    }
    mostrarEnMapa.value = true
  } catch {
    // Sin los datos de Google el registro sigue igual, solo sin precarga.
  }
})

onMounted(async () => {
  const id = route.query.directorio
  if (typeof id !== 'string' || !id) return
  try {
    const f = await directorioFicha(id)
    if (!f) return
    if (f.vinculada) {
      avisoDirectorio.value = `Esa tienda del directorio ya está activa en ${marca.nombre}.`
      return
    }
    ficha.value = f
    if (!nombre.value.trim()) nombre.value = f.nombre
    if (!ubicacion.value.direccion.trim()) {
      ubicacion.value = { direccion: f.direccion || '', lat: f.lat, lng: f.lng, place_id: null }
    }
  } catch {
    // Sin la ficha el registro sigue igual, solo sin precarga.
  }
})

async function registrar() {
  error.value = ''
  if (!nombre.value.trim()) return (error.value = 'Escribe el nombre de tu tienda.')
  let tel: string | null = null
  if (telefono.value.trim()) {
    tel = aE164(telefono.value)
    if (!tel) return (error.value = 'El teléfono no parece válido. Escribe 10 dígitos.')
  }
  if (!conSesion.value) {
    if (!correo.value.trim()) return (error.value = 'Escribe tu correo.')
    if (contrasena.value.length < 6) return (error.value = 'La contraseña debe tener al menos 6 caracteres.')
  }
  ocupado.value = true
  try {
    if (!conSesion.value) await sesion.registrarse(correo.value.trim(), contrasena.value)
    const u = ubicacion.value
    await sesion.crearTienda({
      nombre: nombre.value.trim(),
      telefono: tel,
      direccion: u.direccion.trim(),
      lat: u.lat,
      lng: u.lng,
      place_id: u.place_id,
      mostrar_en_mapa: mostrarEnMapa.value,
    })
    if (negocioGoogle.value) {
      const g = negocioGoogle.value
      // La tienda ya existe: si el reclamo falla, no se detiene el registro.
      await reclamarGoogle(g.id, regionDe(g.lat, g.lng)).catch(() => {})
    }
    if (ficha.value) {
      // La tienda ya existe: si la liga con el directorio falla, no se detiene el registro.
      await vincularDirectorio(ficha.value.id).catch(() => {})
    }
    router.push({ name: 'deudores' })
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    ocupado.value = false
  }
}

async function salir() {
  await sesion.salir()
  router.push({ name: 'inicio' })
}
</script>

<template>
  <PaginaMarca titulo="Registra tu tienda" subtitulo="Un solo paso y empiezas a anotar. Tus clientes no instalan nada: les llega su link por WhatsApp." :puntos="puntos">
    <template #nav>
      <RouterLink v-if="!conSesion" :to="{ name: 'entrar' }" class="btn btn-sm btn-contorno-marca">Entrar</RouterLink>
      <button v-else class="btn btn-sm btn-contorno-marca" @click="salir">Salir</button>
    </template>

    <form class="flex flex-col gap-6" @submit.prevent="registrar">
      <template v-if="!conSesion">
        <p class="titulo text-2xl font-extrabold">Tu cuenta</p>
        <CampoMarca v-model="correo" etiqueta="Correo" type="email" autocomplete="email" placeholder="tu@correo.com" />
        <CampoMarca v-model="contrasena" etiqueta="Contraseña" type="password" autocomplete="new-password" placeholder="Mínimo 6 caracteres" />
        <p class="titulo mt-4 text-2xl font-extrabold">Tu tienda</p>
      </template>
      <p v-else class="text-sm opacity-80">Entraste como {{ sesion.usuario?.email }}. Solo falta tu tienda.</p>

      <Aviso v-if="ficha" tipo="info" texto="Encontramos tu tienda en el directorio del INEGI. Revisa los datos antes de registrarla." />
      <Aviso v-if="negocioGoogle" tipo="info" texto="Estás reclamando tu tienda de Google Maps. Revisa los datos y crea tu cuenta." />
      <Aviso v-else tipo="warning" :texto="avisoDirectorio" />

      <CampoMarca v-model="nombre" etiqueta="Nombre de la tienda" placeholder="Abarrotes La Esquina" />
      <CampoMarca v-model="telefono" etiqueta="Teléfono" opcional type="tel" inputmode="tel" autocomplete="tel" placeholder="55 1234 5678" />
      <CampoDireccion v-model="ubicacion" etiqueta="Dirección" opcional />

      <label class="flex min-h-11 cursor-pointer items-center gap-3">
        <input v-model="mostrarEnMapa" type="checkbox" class="checkbox checkbox-secondary" />
        <span class="font-semibold">Mostrar mi tienda en el mapa de {{ marca.nombre }}</span>
      </label>

      <Aviso :texto="error" />

      <button type="submit" class="btn btn-secondary btn-lg mt-2 w-full" :disabled="ocupado">
        <span v-if="ocupado" class="loading loading-spinner"></span>
        Registrar tienda
      </button>
    </form>

    <template #pie>
      <p v-if="!conSesion" class="text-center">
        ¿Ya tienes cuenta? <RouterLink :to="{ name: 'entrar' }" class="link-marca">Entra aquí</RouterLink>
      </p>
    </template>
  </PaginaMarca>
</template>
