<script setup lang="ts">
// Verifica el teléfono del cliente: le llega un mensaje de bienvenida (WhatsApp o SMS) con un código de
// 6 dígitos, el cliente se lo dicta al tendero y aquí se confirma.
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { enviarCodigoTelefono, confirmarCodigoTelefono, ErrorApp } from '../lib/api'
import { telefonoBonito } from '../lib/telefono'
import Aviso from './Aviso.vue'
import CampoMarca from './CampoMarca.vue'

const props = withDefaults(defineProps<{ clienteId: string; telefono: string; autoEnviar?: boolean }>(), { autoEnviar: false })
const emit = defineEmits<{ verificado: [fecha: string, cartoncito: boolean] }>()

const codigo = ref('')
const enviado = ref(false)
const enviando = ref(false)
const confirmando = ref(false)
const error = ref('')
const aviso = ref('')
const espera = ref(0)
let reloj: ReturnType<typeof setInterval> | null = null

const codigoListo = computed(() => codigo.value.replace(/\D/g, '').length === 6)

function contar(segundos: number) {
  espera.value = segundos
  if (reloj) clearInterval(reloj)
  reloj = setInterval(() => {
    espera.value = Math.max(0, espera.value - 1)
    if (!espera.value && reloj) clearInterval(reloj)
  }, 1000)
}
onBeforeUnmount(() => reloj && clearInterval(reloj))

async function enviar() {
  error.value = ''
  aviso.value = ''
  enviando.value = true
  try {
    const r = await enviarCodigoTelefono(props.clienteId)
    if (r.verificado && r.telefono_verificado_at) return emit('verificado', r.telefono_verificado_at, false)
    enviado.value = true
    aviso.value = `Le mandamos un ${r.canal === 'whatsapp' ? 'WhatsApp' : 'SMS'} con el código a ${telefonoBonito(props.telefono)}.`
    contar(60)
  } catch (e) {
    if (e instanceof ErrorApp && e.codigo === 'ESPERA') contar(60)
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    enviando.value = false
  }
}

async function confirmar() {
  error.value = ''
  confirmando.value = true
  try {
    const r = await confirmarCodigoTelefono(props.clienteId, codigo.value)
    if (r.verificado && r.telefono_verificado_at) emit('verificado', r.telefono_verificado_at, !!r.cartoncito)
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
    if (e instanceof ErrorApp && (e.codigo === 'CODIGO_VENCIDO' || e.codigo === 'DEMASIADOS_INTENTOS')) codigo.value = ''
  } finally {
    confirmando.value = false
  }
}

onMounted(() => props.autoEnviar && enviar())
</script>

<template>
  <div class="verificar flex flex-col gap-3">
    <div>
      <p class="font-bold">Confirma su teléfono</p>
      <p class="text-sm opacity-75">
        Le llega un mensaje de bienvenida con un código de 6 dígitos. Pídele que te lo dicte: así le llega el link de su cartoncito y queda comprobado que el número
        es suyo y que ahí recibe sus recordatorios y cobros CoDi.
      </p>
    </div>

    <Aviso tipo="info" :texto="aviso" />
    <Aviso :texto="error" />

    <form v-if="enviado" class="flex flex-wrap items-end gap-3" @submit.prevent="confirmar">
      <CampoMarca
        v-model="codigo"
        etiqueta="Código que le llegó"
        inputmode="numeric"
        autocomplete="one-time-code"
        placeholder="123456"
        maxlength="6"
        class="min-w-40 flex-1"
      />
      <button type="submit" class="btn btn-primary" :disabled="!codigoListo || confirmando">
        <span v-if="confirmando" class="loading loading-spinner loading-sm"></span>
        Confirmar
      </button>
    </form>

    <button type="button" class="btn btn-secondary btn-sm self-start" :disabled="enviando || espera > 0" @click="enviar">
      <span v-if="enviando" class="loading loading-spinner loading-xs"></span>
      <template v-if="espera > 0">Reenviar en {{ espera }} s</template>
      <template v-else>{{ enviado ? 'Reenviar código' : 'Mandar código' }}</template>
    </button>
  </div>
</template>

<style scoped>
.verificar {
  border: 2px solid var(--marca-borde);
  border-radius: var(--marca-radio-caja);
  padding: 1rem;
}
</style>
