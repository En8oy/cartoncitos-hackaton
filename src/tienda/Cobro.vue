<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { celebrarPago } from '../lib/confeti'
import { useRouter, RouterLink } from 'vue-router'
import { useCobro } from '../composables/useCobro'
import { pesos, pesosAbs } from '../lib/dinero'
import { cuentaRegresiva } from '../lib/fechas'
import Aviso from '../componentes/Aviso.vue'
import Cargando from '../componentes/Cargando.vue'
import QrCobro from '../componentes/QrCobro.vue'

const props = defineProps<{ id: string }>()
const router = useRouter()
const { cobro, cliente, estado, segundos, puedeSimular, cargando, error, cargar, cancelar, simular, generarOtro } =
  useCobro(() => props.id)

const ocupado = ref('')
const errorAccion = ref('')

async function accion(nombre: string, fn: () => Promise<unknown>) {
  errorAccion.value = ''
  ocupado.value = nombre
  try {
    await fn()
  } catch (e) {
    errorAccion.value = e instanceof Error ? e.message : String(e)
  } finally {
    ocupado.value = ''
  }
}

const volverCliente = computed(() => (cobro.value ? { name: 'cliente', params: { id: cobro.value.cliente_id } } : { name: 'deudores' }))

const cancelarCobro = () =>
  accion('cancelar', async () => {
    await cancelar()
    router.push(volverCliente.value)
  })
const simularPago = () => accion('simular', simular)
const otro = () =>
  accion('otro', async () => {
    const nuevo = await generarOtro()
    // LayoutTienda monta de nuevo la pantalla al cambiar la ruta.
    router.replace({ name: 'cobro', params: { id: nuevo.id } })
  })

// Confeti solo cuando el cobro cambia a pagado con la pantalla abierta.
watch(estado, (nuevo, anterior) => {
  if (nuevo === 'pagado' && anterior && anterior !== 'pagado' && anterior !== 'cargando') celebrarPago()
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <RouterLink :to="volverCliente" class="link link-hover text-sm">← {{ cliente?.nombre || 'Volver' }}</RouterLink>

    <Cargando v-if="cargando" texto="Cargando cobro…" />
    <Aviso v-else-if="error && !cobro" :texto="error" :reintentar="cargar" />

    <section v-else-if="cobro" class="card bg-base-100 ">
      <div class="card-body items-center gap-4 p-5 text-center">
        <p class="text-base-content/70">{{ cliente?.nombre ? `Cobro a ${cliente.nombre}` : 'Cobro con CoDi' }}</p>
        <p class="monto text-4xl font-bold text-secondary">{{ pesos(cobro.monto_centavos) }}</p>
        <p v-if="cobro.folio" class="text-xs font-extrabold uppercase tracking-[0.15em] opacity-70">Folio {{ String(cobro.folio).padStart(6, '0') }}</p>

        <!-- Pendiente -->
        <template v-if="estado === 'pendiente'">
          <div class="badge badge-info gap-2"><span class="loading loading-ring loading-xs"></span> Esperando pago</div>
          <QrCobro :cobro="cobro" />
          <p class="text-sm text-base-content/70">Pídele que lo escanee con la app de su banco (CoDi).</p>
          <p v-if="segundos !== null" class="text-sm">Vence en <span class="monto font-semibold">{{ cuentaRegresiva(segundos) }}</span></p>

          <Aviso :texto="errorAccion" />
          <div class="flex w-full flex-col gap-2">
            <button v-if="puedeSimular" class="btn btn-accent btn-lg" :disabled="!!ocupado" @click="simularPago">
              <span v-if="ocupado === 'simular'" class="loading loading-spinner"></span>
              Simular pago (pruebas)
            </button>
            <button class="btn btn-ghost" :disabled="!!ocupado" @click="cancelarCobro">
              <span v-if="ocupado === 'cancelar'" class="loading loading-spinner"></span>
              Cancelar cobro
            </button>
          </div>
        </template>

        <!-- Pagado -->
        <template v-else-if="estado === 'pagado'">
          <div class="flex size-20 items-center justify-center rounded-full bg-success text-success-content">
            <svg xmlns="http://www.w3.org/2000/svg" class="size-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="m5 13 4 4L19 7" /></svg>
          </div>
          <h2 class="text-2xl font-bold text-success">¡Pago recibido!</h2>
          <p v-if="cobro.monto_pagado_centavos && cobro.monto_pagado_centavos !== cobro.monto_centavos">
            Pagó <span class="monto font-semibold">{{ pesos(cobro.monto_pagado_centavos) }}</span>.
          </p>
          <p v-if="cliente">
            {{ cliente.saldo_centavos >= 0 ? 'Ahora debe' : 'Saldo a favor' }}
            <span class="monto font-bold">{{ pesosAbs(cliente.saldo_centavos) }}</span>
          </p>
          <RouterLink :to="volverCliente" class="btn btn-primary w-full">Listo</RouterLink>
        </template>

        <!-- Expirado o cancelado -->
        <template v-else-if="estado === 'expirado'">
          <h2 class="text-xl font-bold">Este cobro ya no está activo</h2>
          <p class="text-base-content/70">Venció o se canceló. Si el cliente ya lo pagó, el abono aparecerá solo.</p>
          <Aviso :texto="errorAccion" />
          <button class="btn btn-secondary btn-lg w-full" :disabled="!!ocupado" @click="otro">
            <span v-if="ocupado === 'otro'" class="loading loading-spinner"></span>
            Generar otro
          </button>
          <RouterLink :to="volverCliente" class="btn btn-ghost w-full">Volver al cliente</RouterLink>
        </template>
      </div>
    </section>
  </div>
</template>
