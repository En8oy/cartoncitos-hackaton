<script setup lang="ts">
withDefaults(defineProps<{ texto?: string }>(), { texto: 'Cargando…' })
</script>

<template>
  <div class="flex items-center justify-center gap-3 py-10 text-base-content/70">
    <span class="loading loading-spinner"></span>
    <span>{{ texto }}</span>
  </div>
</template>
