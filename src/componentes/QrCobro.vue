<script setup lang="ts">
import QrcodeVue from 'qrcode.vue'
import type { CobroPublico } from '../types/dominio'

// Pinta el cobro: imagen del QR si Pey la da; si no, genera el QR con
// qr_contenido; si solo hay link, muestra un botón.
withDefaults(
  defineProps<{
    cobro: Pick<CobroPublico, 'qr_imagen_url' | 'qr_contenido' | 'link'>
    tamano?: number
  }>(),
  { tamano: 240 },
)
</script>

<template>
  <div class="flex flex-col items-center gap-3">
    <div v-if="cobro.qr_imagen_url || cobro.qr_contenido" class="rounded-box bg-base-100 p-3 ">
      <img
        v-if="cobro.qr_imagen_url"
        :src="cobro.qr_imagen_url"
        alt="Código QR de CoDi"
        :width="tamano"
        :height="tamano"
      />
      <QrcodeVue v-else :value="cobro.qr_contenido ?? undefined" :size="tamano" level="M" render-as="svg" />
    </div>
    <a
      v-if="cobro.link"
      :href="cobro.link"
      target="_blank"
      rel="noopener"
      class="btn btn-secondary"
    >Abrir el cobro en tu banco</a>
    <p v-if="!cobro.qr_imagen_url && !cobro.qr_contenido && !cobro.link" class="text-base-content/70">
      El cobro se creó, pero no llegó el código. Intenta generar otro.
    </p>
  </div>
</template>
