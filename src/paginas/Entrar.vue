<script setup lang="ts">
import { ref } from 'vue'
import { useRouter, useRoute, RouterLink } from 'vue-router'
import { marca } from '../config/marca'
import { useSesion } from '../stores/sesion'
import Aviso from '../componentes/Aviso.vue'
import PaginaMarca from '../componentes/PaginaMarca.vue'
import CampoMarca from '../componentes/CampoMarca.vue'

interface Punto {
  t: string
  d: string
}

const puntos: Punto[] = [
  { t: 'Quién te debe', d: 'Saldos, niveles y días de atraso en una lista.' },
  { t: 'Cobra con CoDi', d: 'Tu cliente paga desde la app de su banco.' },
  { t: 'Cobrar hoy', d: 'Recordatorios listos para mandar por WhatsApp.' },
]

const sesion = useSesion()
const router = useRouter()
const route = useRoute()

const correo = ref('')
const contrasena = ref('')
const error = ref('')
const ocupado = ref('')

async function irDespues() {
  if (!sesion.tienda) return router.push({ name: 'registro' })
  const siguiente = typeof route.query.siguiente === 'string' && route.query.siguiente.startsWith('/tienda')
    ? route.query.siguiente
    : '/tienda'
  return router.push(siguiente)
}

async function entrar() {
  error.value = ''
  if (!correo.value || !contrasena.value) {
    error.value = 'Escribe tu correo y tu contraseña.'
    return
  }
  ocupado.value = 'entrar'
  try {
    await sesion.entrar(correo.value.trim(), contrasena.value)
    await irDespues()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    ocupado.value = ''
  }
}
</script>

<template>
  <PaginaMarca titulo="Entra a tu tienda" :subtitulo="marca.descripcion" :puntos="puntos">
    <template #nav>
      <RouterLink :to="{ name: 'registro' }" class="btn btn-sm btn-contorno-marca">Registrar tienda</RouterLink>
    </template>

    <form class="flex flex-col gap-7" @submit.prevent="entrar">
      <p class="titulo text-2xl font-extrabold">Tus datos</p>
      <CampoMarca v-model="correo" etiqueta="Correo" type="email" autocomplete="email" placeholder="tu@correo.com" />
      <CampoMarca v-model="contrasena" etiqueta="Contraseña" type="password" autocomplete="current-password" placeholder="••••••" />

      <Aviso :texto="error" />

      <button type="submit" class="btn btn-secondary btn-lg mt-2 w-full" :disabled="!!ocupado">
        <span v-if="ocupado === 'entrar'" class="loading loading-spinner"></span>
        Entrar
      </button>
    </form>

    <template #pie>
      <div class="space-y-3 text-center">
        <p>
          ¿Nuevo aquí?
          <RouterLink :to="{ name: 'registro' }" class="link-marca">Registra tu tienda</RouterLink>
        </p>
      </div>
    </template>
  </PaginaMarca>
</template>
