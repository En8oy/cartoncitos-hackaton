<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useCartoncito, type PayloadActualizado } from '../composables/useCartoncito'
import { useReloj } from '../composables/useReloj'
import { leerCobroLocal, puedeSimularLocal } from '../lib/cobroLocal'
import { consultarCobro, simularPago } from '../lib/api'
import { pesos, pesosAbs } from '../lib/dinero'
import { segundosHasta, cuentaRegresiva } from '../lib/fechas'
import { marca } from '../config/marca'
import Aviso from '../componentes/Aviso.vue'
import Cargando from '../componentes/Cargando.vue'
import QrCobro from '../componentes/QrCobro.vue'
import { celebrarPago } from '../lib/confeti'
import type { CobroPublico, EstadoCobro } from '../types/dominio'

// 'cargando' nunca se asigna, pero el watch del confeti lo contempla.
type EstadoPantalla = EstadoCobro | 'desconocido' | 'cargando'

const props = defineProps<{ token: string; id: string }>()

const local = leerCobroLocal(props.id)
const cobro = ref<CobroPublico | null>(local?.cobro || null)
const estado = ref<EstadoPantalla>(local?.cobro?.estado || 'pendiente') // pendiente | pagado | expirado | desconocido
const cargandoCobro = ref(!cobro.value)
const errorCobro = ref('')
const ahora = useReloj(1000)

// Broadcast 'actualizado' con nuestro cobro_id = pagado.
const { datos, cobroEnCurso, cargar } = useCartoncito(() => props.token, {
  alActualizar: (p: PayloadActualizado) => {
    if (p.cobro_id === props.id) estado.value = 'pagado'
  },
})

const puedeSimular = computed(() => local?.puede_simular ?? datos.value?.puede_simular ?? puedeSimularLocal())
const segundos = computed(() => segundosHasta(cobro.value?.expira_at, ahora.value))
const vencido = computed(() => estado.value === 'pendiente' && segundos.value !== null && segundos.value <= 0)

async function revisarEstado() {
  try {
    const r = await consultarCobro(props.id, props.token)
    if (r?.cobro) {
      cobro.value = { ...cobro.value, ...r.cobro }
      estado.value = r.cobro.estado
      return true
    }
  } catch { /* función no disponible o sin red */ }
  return false
}

onMounted(async () => {
  if (!cobro.value) {
    const ok = await revisarEstado()
    if (!ok) errorCobro.value = 'No pudimos mostrar este cobro. Vuelve y genera uno nuevo.'
    cargandoCobro.value = false
  }
})

// Respaldo: si el cobro deja de estar "en curso" en el cartoncito, averiguar qué pasó.
watch(cobroEnCurso, async (actual, anterior) => {
  if (estado.value !== 'pendiente' || !datos.value) return
  if (actual?.id === props.id) return
  if (anterior === undefined && !cobro.value) return
  const ok = await revisarEstado()
  if (!ok) estado.value = 'desconocido'
})

const simulando = ref(false)
const errorSimular = ref('')
async function simular() {
  errorSimular.value = ''
  simulando.value = true
  try {
    await simularPago(props.id, props.token)
    await cargar()
  } catch (e) {
    errorSimular.value = e instanceof Error ? e.message : String(e)
  } finally {
    simulando.value = false
  }
}

// Confeti cuando el pago se confirma con la página abierta.
watch(estado, (nuevo, anterior) => {
  if (nuevo === 'pagado' && anterior && anterior !== 'pagado' && anterior !== 'cargando') celebrarPago()
})
</script>

<template>
  <div class="min-h-dvh bg-base-200/60 px-4 py-6">
    <main class="mx-auto flex w-full max-w-md flex-col gap-4">
      <RouterLink :to="{ name: 'mi-cartoncito', params: { token } }" class="link link-hover text-sm">← {{ marca.tarjetaMi }}</RouterLink>

      <Cargando v-if="cargandoCobro" texto="Preparando tu cobro…" />
      <Aviso v-else-if="errorCobro" :texto="errorCobro" />

      <section v-else-if="cobro" class="card bg-base-100 ">
        <div class="card-body items-center gap-4 p-5 text-center">
          <p class="text-base-content/70">Abono a {{ datos?.tienda?.nombre || 'tu tienda' }}</p>
          <p class="monto text-4xl font-bold text-primary">{{ pesos(cobro.monto_centavos) }}</p>
          <p v-if="cobro.folio" class="text-xs font-extrabold uppercase tracking-[0.15em] opacity-70">Folio {{ String(cobro.folio).padStart(6, '0') }}</p>

          <template v-if="estado === 'pagado'">
            <div class="flex size-20 items-center justify-center rounded-full bg-success text-success-content">
              <svg xmlns="http://www.w3.org/2000/svg" class="size-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="m5 13 4 4L19 7" /></svg>
            </div>
            <h1 class="text-2xl font-bold text-success">¡Gracias! Tu abono llegó</h1>
            <p v-if="datos">
              {{ datos.saldo_centavos >= 0 ? 'Ahora debes' : 'Saldo a favor' }}
              <span class="monto font-bold">{{ pesosAbs(datos.saldo_centavos) }}</span>
            </p>
            <RouterLink :to="{ name: 'mi-cartoncito', params: { token } }" class="btn btn-primary w-full">Ver mi {{ marca.tarjeta }}</RouterLink>
          </template>

          <template v-else-if="estado === 'expirado' || vencido">
            <h1 class="text-xl font-bold">Este cobro ya venció</h1>
            <p class="text-base-content/70">Si ya lo pagaste, tu abono aparecerá solo. Si no, genera otro.</p>
            <RouterLink :to="{ name: 'mi-cartoncito', params: { token } }" class="btn btn-primary w-full">Generar otro</RouterLink>
          </template>

          <template v-else-if="estado === 'desconocido'">
            <h1 class="text-xl font-bold">Este cobro ya no está pendiente</h1>
            <p class="text-base-content/70">Revisa tu {{ marca.tarjeta }} para ver si tu abono ya llegó.</p>
            <RouterLink :to="{ name: 'mi-cartoncito', params: { token } }" class="btn btn-primary w-full">Ver mi {{ marca.tarjeta }}</RouterLink>
          </template>

          <template v-else>
            <div class="badge badge-info gap-2"><span class="loading loading-ring loading-xs"></span> Esperando tu pago</div>
            <template v-if="cobro.qr_contenido || cobro.qr_imagen_url || cobro.link">
              <QrCobro :cobro="cobro" />
              <ol class="list-inside list-decimal text-left text-sm text-base-content/80">
                <li>Abre la app de tu banco y busca CoDi.</li>
                <li>Escanea el código (desde otro celular o con una captura).</li>
                <li>Aprueba el pago. Esta página se actualiza sola.</li>
              </ol>
            </template>
            <template v-else>
              <p class="titulo text-2xl font-extrabold">Te mandamos la solicitud a tu celular</p>
              <ol class="list-inside list-decimal text-left text-sm text-base-content/80">
                <li>Abre la app de tu banco: te llegó una solicitud de pago CoDi.</li>
                <li>Revisa el monto y apruébala.</li>
                <li>Esta página se actualiza sola.</li>
              </ol>
              <p class="text-xs text-base-content/60">¿No te llegó? Tu número debe estar registrado en CoDi en la app de tu banco. También puedes regresar y pagar con QR.</p>
            </template>
            <p v-if="segundos !== null" class="text-sm">Vence en <span class="monto font-semibold">{{ cuentaRegresiva(segundos) }}</span></p>
            <button v-if="puedeSimular" class="btn btn-accent w-full" :disabled="simulando" @click="simular">
              <span v-if="simulando" class="loading loading-spinner"></span>
              Simular pago (pruebas)
            </button>
            <Aviso :texto="errorSimular" />
          </template>
        </div>
      </section>
    </main>
  </div>
</template>
