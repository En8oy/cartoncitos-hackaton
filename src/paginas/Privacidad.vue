<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { marca } from '../config/marca'

// Aviso de privacidad simplificado. Texto base para el hackatón: conviene que
// lo revise alguien que conozca la LFPDPPP antes de usarlo con clientes reales.
interface Seccion {
  t: string
  d: string
}

const secciones: Seccion[] = [
  {
    t: '¿Quién es responsable de tus datos?',
    d: `La tienda que te dio de alta en ${marca.nombre} es la responsable de tus datos. ${marca.nombre} es la herramienta que usa para llevar tu cuenta.`,
  },
  {
    t: '¿Qué datos guardamos?',
    d: 'Tu nombre, tu número de teléfono y los movimientos de tu cuenta: lo que te fían, lo que abonas y las fechas. No guardamos datos de tu banco ni de tus tarjetas.',
  },
  {
    t: '¿Para qué los usamos?',
    d: 'Para llevar tu cuenta con la tienda, confirmar con un código por WhatsApp o SMS que tu número es tuyo, mostrarte tu saldo en tu link personal, generar tus cobros con CoDi y, si lo aceptas, avisarte por WhatsApp o SMS de cada fiado y pago, mandarte recordatorios antes y el día que te toca pagar y, ese día, una solicitud de cobro CoDi a la app de tu banco que solo se paga si tú la apruebas. Para dejar de recibir los mensajes, responde BAJA.',
  },
  {
    t: '¿Con quién se comparten?',
    d: 'Con nadie para fines comerciales. Solo los procesan los servicios que hacen funcionar la app: Pey y CoDi para cobrar tus abonos, WhatsApp y httpSMS para enviarte el código, los avisos, los recordatorios y los recibos, y nuestro proveedor de base de datos para guardarlos de forma segura.',
  },
  {
    t: 'Si tienes una tienda',
    d: 'Para que tus cobros lleguen directo a tu cuenta, le pasamos a Pey tu CLABE, el nombre del titular y, si lo das, tu RFC. Nosotros solo guardamos el nombre, el banco y los últimos 4 dígitos. El dinero nunca pasa por nosotros.',
  },
  {
    t: 'Tu link es personal',
    d: 'Quien tenga tu link puede ver tu saldo. Si lo compartiste por error, pide a tu tienda uno nuevo: el anterior deja de funcionar.',
  },
  {
    t: 'Tus derechos',
    d: 'Puedes dejar de recibir recordatorios en cualquier momento desde tu link o respondiendo BAJA a un mensaje. Para ver, corregir o borrar tus datos (derechos ARCO), pídeselo a tu tienda.',
  },
]
</script>

<template>
  <div class="min-h-dvh bg-portada text-portada-texto">
    <nav class="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
      <RouterLink to="/" class="titulo-cartel text-2xl lowercase">{{ marca.nombre }}<span class="text-secondary">.</span></RouterLink>
    </nav>
    <main class="mx-auto max-w-3xl px-5 pb-16 pt-6">
      <p class="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em] text-secondary">
        <span class="size-2 bg-secondary"></span>Aviso de privacidad
      </p>
      <h1 class="titulo-cartel mt-3 text-5xl md:text-6xl">Tus datos, claros.</h1>
      <p class="mt-4 max-w-2xl text-lg opacity-80">Qué guardamos, para qué y cómo puedes decidir sobre ellos.</p>

      <ol class="mt-10 divide-y divide-portada-texto/15 border-y border-portada-texto/15">
        <li v-for="(s, i) in secciones" :key="s.t" class="grid gap-2 py-6 md:grid-cols-[3rem_1fr]">
          <span class="text-sm font-bold text-secondary">{{ String(i + 1).padStart(2, '0') }}</span>
          <div>
            <h2 class="titulo text-xl font-extrabold">{{ s.t }}</h2>
            <p class="mt-2 leading-relaxed opacity-80">{{ s.d }}</p>
          </div>
        </li>
      </ol>
    </main>
  </div>
</template>
