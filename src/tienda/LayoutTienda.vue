<script setup lang="ts">
import { computed, ref, provide } from 'vue'
import { RouterView, RouterLink, useRoute, useRouter } from 'vue-router'
import { marca } from '../config/marca'
import { useSesion } from '../stores/sesion'
import Aviso from '../componentes/Aviso.vue'
import DialogoFiar from '../componentes/DialogoFiar.vue'
import DialogoCobrar from '../componentes/DialogoCobrar.vue'
import { pesos } from '../lib/dinero'

const sesion = useSesion()
const route = useRoute()
const router = useRouter()

async function salir() {
  await sesion.salir()
  router.push({ name: 'inicio' })
}

// Las pantallas marcadas como "amplio" (el dashboard) usan todo el ancho en escritorio.
const amplio = computed(() => route.meta.ancho === 'amplio')

const secciones = [
  { nombre: 'deudores', texto: 'Inicio', icono: 'M3 11l9-7 9 7M5 10v10h14V10' },
  { nombre: 'cliente-nuevo', texto: 'Nuevo cliente', icono: 'M12 5v14M5 12h14' },
  { nombre: 'ajustes', texto: 'Ajustes', icono: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4' },
]
// Iconos del dock en celular (trazos de 24×24).
const iconos = {
  inicio: 'M3 11l9-7 9 7M5 10v10h14V10',
  fiar: 'M12 5v14M5 12h14',
  cobrar: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2M18 14h2v2M14 18h2v2M18 20h2',
  alta: 'M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 8v6M16 11h6',
  ajustes: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4',
}
const activa = (n: string) => route.name === n

// Anotar fiado desde cualquier pantalla: en la ficha de un cliente, ya va con él.
const dialogoFiar = ref<InstanceType<typeof DialogoFiar> | null>(null)
function abrirFiar(clienteId: string | null = null): void {
  const id = clienteId || (route.name === 'cliente' ? (route.params.id as string) : null)
  dialogoFiar.value?.abrir(id)
}
provide<(id?: string | null) => void>('abrirFiar', abrirFiar)

// Cobrar con CoDi desde cualquier pantalla: en la ficha de un cliente, ya va con él.
const dialogoCobrar = ref<InstanceType<typeof DialogoCobrar> | null>(null)
function abrirCobrar(clienteId: string | null = null): void {
  const id = clienteId || (route.name === 'cliente' ? (route.params.id as string) : null)
  dialogoCobrar.value?.abrir(id)
}
provide<(id?: string | null) => void>('abrirCobrar', abrirCobrar)

const aviso = ref('')
function alAnotar({ nombre, monto_centavos }: { nombre: string; monto_centavos: number }) {
  aviso.value = `Anotado: ${pesos(monto_centavos)} a ${nombre}`
  setTimeout(() => (aviso.value = ''), 4000)
}
function alCobrar({ nombre, monto_centavos }: { nombre: string; monto_centavos: number }) {
  aviso.value = `${nombre} abonó ${pesos(monto_centavos)}`
  setTimeout(() => (aviso.value = ''), 4000)
}
</script>

<template>
  <div class="min-h-dvh overflow-x-clip bg-base-100 pb-28 lg:pb-10">
    <!-- Escritorio: barra superior. En celular y tablet la única navegación es el dock de abajo. -->
    <header class="sticky top-0 z-30 hidden bg-portada text-portada-texto lg:block">
      <div class="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-3 md:px-8">
        <RouterLink :to="{ name: 'deudores' }" class="flex min-w-0 items-baseline gap-3">
          <span class="titulo-cartel shrink-0 text-xl lowercase">{{ marca.nombre }}<span class="text-secondary">.</span></span>
          <span class="truncate text-sm font-semibold opacity-80">{{ sesion.tienda?.nombre || 'Mi tienda' }}</span>
        </RouterLink>

        <div class="flex items-center gap-1">
          <nav class="mr-2 flex items-center gap-1">
            <RouterLink
              v-for="s in secciones"
              :key="s.nombre"
              :to="{ name: s.nombre }"
              class="nav-enlace"
              :class="{ 'nav-activa': activa(s.nombre) }"
            >{{ s.texto }}</RouterLink>
          </nav>
          <button class="btn btn-sm btn-contorno-marca" @click="abrirFiar()">+ Anotar fiado</button>
          <button class="btn btn-secondary btn-sm" @click="abrirCobrar()">Cobrar con CoDi</button>
          <span v-if="sesion.esDemo" class="shrink-0 rounded-full border-2 border-secondary px-2.5 py-0.5 text-xs font-bold uppercase tracking-widest text-secondary">Demo</span>
          <button class="btn-salir" title="Salir" aria-label="Salir" @click="salir">
            <svg xmlns="http://www.w3.org/2000/svg" class="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" /></svg>
            <span class="hidden lg:inline">Salir</span>
          </button>
        </div>
      </div>
    </header>

    <main class="mx-auto w-full px-4" :class="amplio ? 'max-w-7xl md:px-8' : 'max-w-xl py-4'">
      <Aviso
        v-if="sesion.errorTienda"
        :texto="sesion.errorTienda"
        :reintentar="sesion.cargarTienda"
        class="my-4"
      />
      <!-- Solo se anima el contenido; la barra queda fija. -->
      <RouterView v-slot="{ Component }">
        <Transition name="pagina" mode="out-in">
          <component :is="Component" :key="route.path" />
        </Transition>
      </RouterView>
    </main>

    <DialogoFiar ref="dialogoFiar" @anotado="alAnotar" />
    <DialogoCobrar ref="dialogoCobrar" @pagado="alCobrar" />
    <div v-if="aviso" class="toast toast-center z-40 mb-24 lg:mb-4">
      <div class="alert alert-success">{{ aviso }}</div>
    </div>

    <!-- Navegación única en celular y tablet: las tres acciones principales al alcance del pulgar -->
    <nav class="dock-tienda" aria-label="Navegación principal">
      <RouterLink :to="{ name: 'deudores' }" class="dock-item" :class="{ 'dock-activo': activa('deudores') }">
        <svg xmlns="http://www.w3.org/2000/svg" class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="iconos.inicio" /></svg>
        <span>Inicio</span>
      </RouterLink>
      <button type="button" class="dock-item" @click="abrirFiar()">
        <svg xmlns="http://www.w3.org/2000/svg" class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="iconos.fiar" /></svg>
        <span>Fiar</span>
      </button>
      <button type="button" class="dock-item dock-cobrar" @click="abrirCobrar()">
        <span class="dock-cobrar-icono">
          <svg xmlns="http://www.w3.org/2000/svg" class="size-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="iconos.cobrar" /></svg>
        </span>
        <span>Cobrar</span>
      </button>
      <RouterLink :to="{ name: 'cliente-nuevo' }" class="dock-item" :class="{ 'dock-activo': activa('cliente-nuevo') }">
        <svg xmlns="http://www.w3.org/2000/svg" class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="iconos.alta" /></svg>
        <span>Alta</span>
      </RouterLink>
      <RouterLink :to="{ name: 'ajustes' }" class="dock-item" :class="{ 'dock-activo': activa('ajustes') }">
        <svg xmlns="http://www.w3.org/2000/svg" class="size-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="iconos.ajustes" /></svg>
        <span>Ajustes</span>
      </RouterLink>
    </nav>
  </div>
</template>

<style scoped>
.nav-enlace {
  position: relative;
  padding: 0.4rem 0.75rem;
  font-size: 0.9rem;
  font-weight: 600;
  opacity: 0.75;
}
.nav-enlace:hover { opacity: 1; }
.nav-activa { opacity: 1; }
.nav-activa::after {
  content: '';
  position: absolute;
  left: 0.75rem;
  right: 0.75rem;
  bottom: -0.15rem;
  height: 3px;
  background: var(--marca-secundario);
}
/* Dock de celular: barra índigo, cobrar al centro y destacado */
.dock-tienda {
  display: none;
}
/* Con CSS propio (no con lg:hidden): el estilo con scope ganaría a la utilidad de Tailwind */
@media (max-width: 1023px) {
  .dock-tienda { display: grid; }
}
.dock-tienda {
  position: fixed;
  inset: auto 0 0 0;
  z-index: 30;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  align-items: end;
  padding: 0.4rem 0.5rem calc(0.4rem + env(safe-area-inset-bottom));
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
}
.dock-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 0.2rem;
  min-height: 3.25rem;
  padding: 0.25rem 0;
  font-size: 0.72rem;
  font-weight: 700;
  opacity: 0.75;
  -webkit-tap-highlight-color: transparent;
  transition: opacity 0.15s, color 0.15s;
}
.dock-item:active { opacity: 1; }
.dock-item:focus-visible { outline: 3px solid var(--marca-secundario); outline-offset: 2px; border-radius: 0.75rem; }
.dock-activo { opacity: 1; color: var(--marca-secundario); }
.dock-cobrar { opacity: 1; }
.dock-cobrar-icono {
  display: grid;
  place-items: center;
  width: 3.5rem;
  height: 3.5rem;
  margin-top: -1.6rem;
  border-radius: 999px;
  background: var(--marca-secundario);
  color: var(--marca-secundario-texto);
  border: 4px solid var(--marca-portada);
  transition: transform 0.15s;
}
.dock-cobrar:active .dock-cobrar-icono { transform: scale(0.94); }
.btn-salir {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-left: 0.25rem;
  padding: 0.35rem 0.6rem;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 600;
  opacity: 0.8;
  transition: opacity 0.15s, background-color 0.15s;
}
.btn-salir:hover {
  opacity: 1;
  background: color-mix(in oklab, var(--marca-portada-texto) 12%, transparent);
}
</style>
