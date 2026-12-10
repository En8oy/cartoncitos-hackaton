<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <main class="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
    <h1 class="text-2xl font-bold">Esta página no existe</h1>
    <p class="text-base-content/70">Revisa el link o vuelve al inicio.</p>
    <RouterLink to="/" class="btn btn-primary">Ir al inicio</RouterLink>
  </main>
</template>
