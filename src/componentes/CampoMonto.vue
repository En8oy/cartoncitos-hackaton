<script setup lang="ts">
// Input de monto en pesos. v-model guarda el texto; el padre convierte con aCentavos().
// Mismo diseño que CampoMarca, con prefijo "$".
import CampoMarca from './CampoMarca.vue'

const modelo = defineModel<string>({ default: '' })
withDefaults(
  defineProps<{
    etiqueta?: string
    ayuda?: string
    autofocus?: boolean
  }>(),
  { etiqueta: 'Monto', ayuda: '', autofocus: false },
)
</script>

<template>
  <CampoMarca
    v-model="modelo"
    :etiqueta="etiqueta"
    :ayuda="ayuda"
    prefijo="$"
    type="text"
    inputmode="decimal"
    autocomplete="off"
    placeholder="0.00"
    class="monto"
    :autofocus="autofocus"
  />
</template>
