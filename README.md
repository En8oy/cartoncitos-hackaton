# Cartoncitos

**Fiado claro, cobro con CoDi.** → https://cartoncitos.vinery.dev

▶ **[Ver el video (1:39)](https://drive.google.com/file/d/1Xo3UUmMBsAUw3I7wgn7Zv5lavpp9CaW3/view?usp=sharing)**, con cobros CoDi reales de punta a punta.

Fiado digital para tiendas de abarrotes y misceláneas, cobrado con CoDi a través de la API de Pey. Proyecto para el Hackatón México 2026 de Pey.

**Qué hace:** el tendero anota lo que fía (la base de datos respeta el límite del nivel de cada cliente), le cobra con un QR de CoDi o con una solicitud de pago a su celular, y el saldo baja solo en la pantalla de la tienda y en el link personal del cliente cuando Pey confirma el pago. Al cliente le avisa por WhatsApp de cada fiado y de cada recibo, y el día que le toca pagar le manda solo el cobro CoDi a la app de su banco.

## Documentación

| Documento | Para qué |
| --- | --- |
| [`docs/entrega.md`](docs/entrega.md) | Descripción, cómo probarlo, límites conocidos y componentes de terceros |
| [`docs/contratos.md`](docs/contratos.md) | Interfaz entre front y backend: esquema, RLS, RPC, Edge Functions, tiempo real |
| [`docs/pey.md`](docs/pey.md) | Cómo usamos la API de Pey |
| [`docs/decisiones.md`](docs/decisiones.md) | Qué se decidió y por qué |
| [`docs/operacion.md`](docs/operacion.md) | Cómo correr, probar, desplegar y operar |
| [`docs/brand-guidelines.md`](docs/brand-guidelines.md) | Marca: voz, paleta, tipografía, componentes |

## Stack

| Capa | Elección |
| --- | --- |
| Front | Vue 3 + Vite (TypeScript estricto, `<script setup lang="ts">`, vue-tsc en el build), Vue Router, Pinia, Tailwind 4 + daisyUI 5 |
| Datos | Supabase Postgres con RLS en todas las tablas, Realtime, pg_cron |
| Servidor | Supabase Edge Functions (Deno, TypeScript) |
| Pagos | API de Pey (`https://api.pey.mx`): CoDi por QR y por notificación al celular; webhooks Standard Webhooks |
| Mensajes | WhatsApp con OpenWA (pasarela propia, no oficial) y SMS de respaldo con httpSMS |
| Extras | canvas-confetti, sonidos con Web Audio, pase de Google Wallet |
| Hosting | Vercel (`vercel.json` reescribe toda ruta a `index.html`) |

## Estructura

```
src/
  config/marca.ts        nombre, paletas, tipografía, textos de WhatsApp (única fuente de marca)
  componentes/           CampoMarca, CampoMonto, DialogoFiar, DialogoCobrar, PaginaMarca, QrCobro…
  composables/           useDeudores, useCliente, useCobro, useCartoncito, useNiveles…
  lib/                   api.ts (Edge Functions/RPC), dinero, fechas, enlaces, confeti, sonidos
  paginas/               Landing, Entrar, Registro, Privacidad
  tienda/                LayoutTienda, Deudores (dashboard), ClienteNuevo, ClienteDetalle, Cobro, Ajustes
  cliente/               MiCartoncito (/c/:token), PagoCliente
supabase/
  migrations/            21 migraciones (esquema, vista, triggers, periodos, pagos, demo, RLS, cron…)
  functions/             16 Edge Functions + _shared (pey.ts, mensajes.ts, recibos.ts, wallet.ts…)
  tests/                 pgTAP (150 pruebas)
scripts/crear-demo.mjs   crea el usuario y la tienda demo
video/pelicula/          video de la entrega en HyperFrames (generar.py escribe las escenas)
docs/                    ver tabla de arriba
```

## Arranque rápido

```bash
npm install
cp .env.example .env.local   # y llena los valores
npm run dev                  # http://localhost:5173
npm run build
```

Base de datos, funciones, secretos y Pey: [`docs/operacion.md`](docs/operacion.md).

## Demo

Entrar con `demo@vinery.dev` / `demo-cartoncito-2026` abre la tienda **Abarrotes La Esquina** con 8 clientes en distintos niveles, vencidos y "cobrar hoy". Se restablece sola cada hora (`reset_demo_interno` vía pg_cron) y no manda mensajes, para no escribirle a desconocidos. Los cobros CoDi son reales: usa montos de $1 a $5.

## Historial

Este repositorio es una copia limpia del de trabajo, que es privado y tiene el historial completo desde el 6 de diciembre de 2026.
