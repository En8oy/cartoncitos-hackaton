<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { marca } from '../config/marca'

// Marco de las páginas de cuenta (registro, entrar): pantalla dividida.
// Escritorio: 70% índigo con el texto | 30% panel claro con el formulario, de arriba a abajo.
// Celular: el bloque de texto arriba y el panel del formulario abajo.
/** Un punto de la lista numerada: título corto (t) y descripción (d). */
interface PuntoMarca {
  t: string
  d: string
}

withDefaults(
  defineProps<{
    etiqueta?: string
    titulo: string
    subtitulo?: string
    puntos?: PuntoMarca[]
  }>(),
  { etiqueta: '', subtitulo: '', puntos: () => [] },
)
</script>

<template>
  <div class="grid min-h-dvh md:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
    <!-- 70%: texto sobre el color de la portada -->
    <section class="flex flex-col bg-portada px-5 py-5 text-portada-texto md:px-12 lg:px-16">
      <RouterLink to="/" class="titulo-cartel text-2xl lowercase">{{ marca.nombre }}<span class="text-secondary">.</span></RouterLink>

      <div class="flex flex-1 flex-col justify-center space-y-4 py-6 md:space-y-6 md:py-16">
        <span v-if="etiqueta" class="inline-block self-start rounded-full border-2 border-secondary px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-secondary">{{ etiqueta }}</span>
        <h1 class="titulo-cartel text-4xl sm:text-5xl md:text-7xl lg:text-8xl">{{ titulo }}</h1>
        <p v-if="subtitulo" class="max-w-2xl text-base opacity-80 sm:text-lg md:text-xl">{{ subtitulo }}</p>
        <!-- En celular se omiten: el formulario debe quedar a la vista sin bajar tanto -->
        <ol v-if="puntos.length" class="hidden max-w-3xl gap-4 pt-2 sm:grid sm:grid-cols-3">
          <li v-for="(p, i) in puntos" :key="p.t" class="border-t-2 border-secondary pt-3">
            <p class="text-sm font-bold text-secondary">{{ String(i + 1).padStart(2, '0') }}</p>
            <p class="titulo mt-1 text-lg font-extrabold">{{ p.t }}</p>
            <p class="mt-1 text-sm opacity-75">{{ p.d }}</p>
          </li>
        </ol>
      </div>
    </section>

    <!-- 30%: panel del formulario, sin tarjeta -->
    <section class="panel-formulario flex flex-col bg-portada-texto px-5 py-5 text-portada md:px-10">
      <div class="flex justify-end">
        <slot name="nav" />
      </div>
      <div class="flex flex-1 flex-col justify-center gap-6 py-6 md:py-10">
        <slot />
        <slot name="pie" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.panel-formulario :deep(.input) {
  background: var(--marca-tarjeta);
  border: 2px solid transparent;
  color: var(--marca-tinta);
}
.panel-formulario :deep(.input:focus-within),
.panel-formulario :deep(.input:focus) {
  border-color: var(--marca-secundario);
  outline: none;
}
/* Botón de contorno sobre el panel claro */
.panel-formulario :deep(.btn-contorno-marca) {
  color: var(--marca-portada);
}
.panel-formulario :deep(.btn-contorno-marca:hover) {
  color: var(--marca-secundario-texto);
}
/* Links sobre el panel claro: color de la portada con subrayado terracota */
.panel-formulario :deep(.link-marca) {
  color: var(--marca-portada);
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: var(--marca-secundario);
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
}
</style>
