<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<template>
  <!-- Transición entre secciones (landing, entrar, tienda, página del cliente). -->
  <RouterView v-slot="{ Component, route }">
    <Transition name="pagina" mode="out-in">
      <component :is="Component" :key="route.matched[0]?.path || route.path" />
    </Transition>
  </RouterView>
</template>
