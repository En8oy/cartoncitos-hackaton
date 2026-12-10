<script setup lang="ts">
// Mensaje de error/aviso con salida opcional (botón Reintentar).
withDefaults(
  defineProps<{
    tipo?: 'error' | 'warning' | 'info' | 'success'
    texto?: string
    reintentar?: (() => unknown) | null
  }>(),
  { tipo: 'error', texto: '', reintentar: null },
)
</script>

<template>
  <div
    v-if="texto"
    role="alert"
    class="alert alert-soft"
    :class="{ 'alert-error': tipo === 'error', 'alert-warning': tipo === 'warning', 'alert-info': tipo === 'info', 'alert-success': tipo === 'success' }"
  >
    <span class="flex-1">{{ texto }}</span>
    <button v-if="reintentar" class="btn btn-sm" @click="reintentar()">Reintentar</button>
  </div>
</template>
