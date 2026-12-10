<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { supabase } from '../lib/supabase'
import { consulta } from '../lib/api'
import { aE164, telefonoBonito } from '../lib/telefono'
import { pesos } from '../lib/dinero'
import { linkCliente } from '../lib/enlaces'
import { marca } from '../config/marca'
import { useSesion } from '../stores/sesion'
import { useNiveles } from '../composables/useNiveles'
import { ErrorApp } from '../lib/api'
import type { Cliente } from '../types/dominio'
import type { TablesInsert } from '../types/database'
import Aviso from '../componentes/Aviso.vue'
import CampoMarca from '../componentes/CampoMarca.vue'
import { celebrarAlta } from '../lib/confeti'
import VerificarTelefono from '../componentes/VerificarTelefono.vue'

const sesion = useSesion()
const { niveles, cargar: cargarNiveles, error: errorNiveles } = useNiveles()

const nombre = ref('')
const telefono = ref('')
const nivelId = ref('')
const error = ref('')
const ocupado = ref(false)
const creado = ref<Cliente | null>(null)
const acepta = ref(false)
const verificado = ref(false)
const cartoncitoEnviado = ref(false)

onMounted(async () => {
  await cargarNiveles()
  if (niveles.value.length && !nivelId.value) nivelId.value = niveles.value[0].id
})

function confirmado(_fecha: string, cartoncito: boolean) {
  verificado.value = true
  cartoncitoEnviado.value = cartoncito
}

async function guardar() {
  error.value = ''
  if (!nombre.value.trim()) return (error.value = 'Escribe el nombre del cliente.')
  const tel = aE164(telefono.value)
  if (!tel) return (error.value = 'El teléfono no parece válido. Escribe 10 dígitos.')
  if (!nivelId.value) return (error.value = 'Elige un nivel.')
  if (!acepta.value) return (error.value = 'Confirma que el cliente aceptó recibir su link y recordatorios.')
  ocupado.value = true
  try {
    // Las rutas de /tienda exigen sesión: la tienda ya está cargada.
    creado.value = await consulta(
      supabase.from('clientes')
        // proxima_fecha_pago la fija el trigger de alta (migración 000004); los tipos generados la piden igual.
        .insert({ tienda_id: sesion.tienda!.id, nivel_id: nivelId.value, nombre: nombre.value.trim(), telefono: tel, acepta_whatsapp: true } as TablesInsert<'clientes'>)
        .select('*').single(),
      'No se pudo guardar el cliente, intenta de nuevo.',
    )
    celebrarAlta()
  } catch (e) {
    error.value = e instanceof ErrorApp && e.codigo === 'DUPLICADO'
      ? 'Ya tienes un cliente con ese teléfono.'
      : e instanceof Error ? e.message : String(e)
  } finally {
    ocupado.value = false
  }
}

function otro() {
  creado.value = null
  verificado.value = false
  cartoncitoEnviado.value = false
  nombre.value = ''
  telefono.value = ''
  acepta.value = false
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <h1 class="text-2xl font-bold">Nuevo cliente</h1>

    <div v-if="creado" class="card bg-base-100 ">
      <div class="card-body gap-3 p-5">
        <h2 class="card-title">¡Listo! {{ creado.nombre }} ya tiene su {{ marca.tarjeta }}</h2>
        <Aviso v-if="verificado" tipo="success" :texto="`Teléfono confirmado: ${telefonoBonito(creado.telefono)}.${cartoncitoEnviado ? ` Ya le mandamos su ${marca.tarjeta}.` : ''}`" />
        <VerificarTelefono v-else :cliente-id="creado.id" :telefono="creado.telefono" auto-enviar @verificado="confirmado" />
        <p v-if="verificado && !cartoncitoEnviado" class="text-base-content/70">
          No se pudo mandar su {{ marca.tarjeta }}. Copia este link y compárteselo:
        </p>
        <p class="break-all text-xs text-base-content/60">{{ linkCliente(creado.token_publico) }}</p>
        <div class="flex gap-2">
          <RouterLink :to="{ name: 'cliente', params: { id: creado.id } }" class="btn btn-primary flex-1">Ver cliente</RouterLink>
          <button class="btn flex-1" @click="otro">Agregar otro</button>
        </div>
      </div>
    </div>

    <form v-else class="flex flex-col gap-3" @submit.prevent="guardar">
      <CampoMarca v-model="nombre" etiqueta="Nombre" autocomplete="off" placeholder="Doña Lupe" />
      <CampoMarca
        v-model="telefono"
        etiqueta="Teléfono (10 dígitos)"
        type="tel"
        inputmode="tel"
        placeholder="55 1234 5678"
        :ayuda="aE164(telefono) ? `Se guardará como ${telefonoBonito(aE164(telefono))} (México)` : ''"
      />

      <fieldset class="fieldset">
        <legend class="fieldset-legend text-base">Nivel de fiado</legend>
        <Aviso :texto="errorNiveles" :reintentar="cargarNiveles" />
        <label v-for="n in niveles" :key="n.id" class="flex cursor-pointer items-center gap-3 rounded-box border border-base-300 bg-base-100 p-3">
          <input v-model="nivelId" type="radio" name="nivel" :value="n.id" class="radio radio-primary" />
          <span class="flex-1 font-semibold">{{ n.nombre }}</span>
          <span class="monto text-base-content/70">hasta {{ pesos(n.limite_centavos) }}</span>
        </label>
      </fieldset>

      <!-- Consentimiento: obligatorio -->
      <div class="consentimiento" :class="{ 'consentimiento-ok': acepta }">
        <label class="flex cursor-pointer items-start gap-3">
          <input v-model="acepta" type="checkbox" class="checkbox checkbox-secondary mt-0.5" />
          <span>
            <span class="block font-bold">El cliente aceptó recibir su link y recordatorios por WhatsApp o SMS</span>
            <span class="mt-1 block text-sm text-base-content/70">
              Pregúntale antes de darlo de alta. Guardamos su nombre, teléfono y lo que te debe para llevar su cuenta,
              mostrarle su saldo en su link y mandarle recordatorios y solicitudes de cobro CoDi el día que le toca pagar. Él lo confirma al abrir su link y puede dejar de recibirlos cuando quiera.
              <RouterLink :to="{ name: 'privacidad' }" target="_blank" class="font-semibold underline underline-offset-2">Aviso de privacidad</RouterLink>
            </span>
          </span>
        </label>
      </div>

      <Aviso :texto="error" />
      <button type="submit" class="btn btn-primary btn-lg" :disabled="ocupado || !acepta">
        <span v-if="ocupado" class="loading loading-spinner"></span>
        Guardar cliente
      </button>
    </form>
  </div>
</template>

<style scoped>
.consentimiento {
  border: 2px solid var(--marca-borde);
  border-radius: var(--marca-radio-caja);
  padding: 1rem;
  transition: border-color 0.15s;
}
.consentimiento-ok { border-color: var(--marca-secundario); }
</style>
