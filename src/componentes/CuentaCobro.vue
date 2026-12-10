<script setup lang="ts">
// Ajustes → "Dónde recibes tu dinero": registra la CLABE de la tienda y muestra su estado.
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useCuentaCobro } from '../composables/useCuentaCobro'
import { useSesion } from '../stores/sesion'
import type { CuentaDeCobro } from '../lib/api'
import Aviso from './Aviso.vue'
import CampoMarca from './CampoMarca.vue'

const sesion = useSesion()
const { datos, cargar, registrar } = useCuentaCobro()
const error = ref('')
const errorForm = ref('')
const cargando = ref(true)
const ocupado = ref(false)
const abierto = ref(false)
const clabe = ref('')
const titular = ref('')
const entidad = ref<'PERSON' | 'BUSINESS'>('PERSON')
const rfc = ref('')

async function refrescar() {
  error.value = ''
  cargando.value = true
  try {
    await cargar(true)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    cargando.value = false
  }
}
const route = useRoute()
const raiz = ref<HTMLElement | null>(null)
onMounted(async () => {
  await refrescar()
  // Desde el tablero o la ventana de cobro se llega con #cuenta-cobro.
  if (route.hash !== '#cuenta-cobro') return
  await nextTick()
  raiz.value?.scrollIntoView({ block: 'center' })
})

const cuentaTexto = (c: CuentaDeCobro) => `${c.banco ?? 'Cuenta'} terminación ${c.ultimos4}`
const digitos = computed(() => clabe.value.replace(/\D/g, ''))
const puedeAgregar = computed(() => !sesion.esDemo && !!datos.value && !datos.value.en_tramite)

async function guardar() {
  errorForm.value = ''
  if (digitos.value.length !== 18) return (errorForm.value = `La CLABE tiene 18 dígitos; llevas ${digitos.value.length}.`)
  if (!titular.value.trim()) return (errorForm.value = 'Escribe el nombre del titular.')
  ocupado.value = true
  try {
    await registrar({ clabe: digitos.value, titular: titular.value.trim(), entidad: entidad.value, rfc: rfc.value.trim() || undefined })
    abierto.value = false
    clabe.value = ''
    rfc.value = ''
  } catch (e) {
    errorForm.value = (e as Error).message
  } finally {
    ocupado.value = false
  }
}
</script>

<template>
  <section id="cuenta-cobro" ref="raiz" class="rounded-box border-2 border-secondary bg-base-100 p-6">
    <p class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.15em]"><span class="size-2.5 bg-secondary"></span>Dónde recibes tu dinero</p>
    <Aviso :texto="error" :reintentar="refrescar" class="mt-3" />
    <p v-if="cargando && !datos" class="mt-4"><span class="loading loading-spinner"></span></p>

    <template v-if="datos">
      <div v-if="datos.activa" class="mt-4 flex flex-wrap items-center gap-3">
        <span class="badge badge-success font-bold">Activa</span>
        <p><b>{{ cuentaTexto(datos.activa) }}</b> · {{ datos.activa.titular }}</p>
      </div>
      <p v-if="datos.activa" class="mt-2 max-w-2xl text-sm opacity-75">Tus cobros llegan directo del banco de tu cliente a esta cuenta.</p>

      <!-- La tienda demo cobra en la cuenta de pruebas de Pey (la ligada a la API key). -->
      <template v-else-if="datos.es_demo">
        <div class="mt-4 flex flex-wrap items-center gap-3">
          <span class="badge badge-success font-bold">Activa</span>
          <span class="badge badge-accent font-bold">De pruebas</span>
          <p><b>BBVA terminación 5713</b> · Cuenta de pruebas de Pey</p>
        </div>
        <p class="mt-2 max-w-2xl text-sm opacity-75">
          Los cobros de esta tienda demo son reales, llegan a esta cuenta y no se devuelven: usa montos de $1 a $5.
          En tu propia tienda, aquí registras tu CLABE y el dinero te llega directo.
        </p>
      </template>

      <Aviso
        v-else tipo="warning" class="mt-4"
        :texto="datos.en_tramite
          ? 'Podrás cobrar en cuanto se active. Mientras, sigue anotando lo que fías.'
          : 'Agrega la cuenta donde quieres recibir tus pagos. Hasta que se active puedes anotar fiados, pero no cobrar.'"
      />

      <div v-if="datos.en_tramite" class="mt-4 rounded-box bg-base-200 p-4">
        <div class="flex flex-wrap items-center gap-3">
          <span class="badge badge-accent font-bold">En revisión</span>
          <p><b>{{ cuentaTexto(datos.en_tramite) }}</b> · {{ datos.en_tramite.titular }}</p>
        </div>
        <p class="mt-2 text-sm opacity-75">Banco de México la está dando de alta en CoDi. Tarda hasta 5 días hábiles. La revisamos todos los días y se activa sola.</p>
        <button type="button" class="btn btn-sm btn-ghost mt-2" :disabled="cargando" @click="refrescar">Revisar ahora</button>
      </div>

      <Aviso v-if="datos.con_error" class="mt-4" :texto="`No se pudo activar ${cuentaTexto(datos.con_error)}. ${datos.con_error.error ?? ''} Puedes registrarla otra vez.`" />

      <button v-if="puedeAgregar && !abierto" type="button" class="btn mt-4" :class="datos.activa ? 'btn-ghost btn-sm' : 'btn-secondary'" @click="abierto = true">
        {{ datos.activa ? 'Cambiar de cuenta' : 'Agregar mi cuenta' }}
      </button>

      <form v-if="puedeAgregar && abierto" class="mt-5 grid max-w-3xl gap-5 md:grid-cols-2" autocomplete="off" @submit.prevent="guardar">
        <CampoMarca v-model="clabe" etiqueta="CLABE (18 dígitos)" inputmode="numeric" autocomplete="off" placeholder="Está en la app de tu banco" class="md:col-span-2" />
        <CampoMarca v-model="titular" etiqueta="Nombre del titular" autocomplete="off" placeholder="Como aparece en el banco" class="md:col-span-2" />
        <fieldset class="flex flex-wrap gap-5">
          <legend class="mb-2 text-sm font-semibold">La cuenta es de</legend>
          <label class="flex min-h-11 cursor-pointer items-center gap-2"><input v-model="entidad" type="radio" value="PERSON" class="radio radio-secondary" /> Una persona</label>
          <label class="flex min-h-11 cursor-pointer items-center gap-2"><input v-model="entidad" type="radio" value="BUSINESS" class="radio radio-secondary" /> Una empresa</label>
        </fieldset>
        <CampoMarca v-model="rfc" etiqueta="RFC" opcional autocomplete="off" />
        <p class="text-sm opacity-75 md:col-span-2">
          Tu banco debe aceptar CoDi. Le pasamos estos datos a Pey para darla de alta; nosotros solo guardamos el nombre, el banco y los últimos 4 dígitos.
          <template v-if="datos.activa"> Mientras la nueva se activa, sigues recibiendo en la actual.</template>
        </p>
        <Aviso :texto="errorForm" class="md:col-span-2" />
        <div class="flex gap-3 md:col-span-2">
          <button type="submit" class="btn btn-secondary" :disabled="ocupado"><span v-if="ocupado" class="loading loading-spinner"></span>Registrar cuenta</button>
          <button type="button" class="btn btn-ghost" :disabled="ocupado" @click="abierto = false">Cancelar</button>
        </div>
      </form>
    </template>
  </section>
</template>
