<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink } from 'vue-router'
import { marca } from '../config/marca'
import { useSesion } from '../stores/sesion'
import QrcodeVue from 'qrcode.vue'

interface Paso {
  quien: string
  titulo: string
  texto: string
}
interface Ventaja {
  t: string
  d: string
}

const sesion = useSesion()

// Recorrido del flujo: cada paso dice quién actúa y qué se ve en su celular.
const pasos: Paso[] = [
  {
    quien: 'Tendero',
    titulo: 'Anota el fiado',
    texto: 'Elige al cliente y escribe cuánto se lleva. Si pasa el límite de su nivel, la app lo frena y te dice cuánto le queda.',
  },
  {
    quien: 'Cliente',
    titulo: 'Le llega por WhatsApp',
    texto: 'Cada fiado le llega con lo que se llevó, lo que debe y el link a su cuenta. Sin app y sin contraseña.',
  },
  {
    quien: 'Tendero',
    titulo: 'Cobra con CoDi',
    texto: 'Mándale el cobro directo a la app de su banco o enséñale el QR en el mostrador. Tu cliente solo aprueba.',
  },
  {
    quien: 'Los dos',
    titulo: 'El saldo baja solo',
    texto: 'En cuanto paga, el abono se registra, el saldo baja en las dos pantallas y a tu cliente le llega su recibo por WhatsApp.',
  },
  {
    quien: marca.nombre,
    titulo: 'El día de pago cobra solo',
    texto: 'Tu cliente elige pagar por semana, quincena o mes. El día que le toca le llegan un WhatsApp y el cobro CoDi a su celular. Tú no haces nada.',
  },
]

const activo = ref(0)
const pausado = ref(false)
const DURACION = 4500
let timer: number | null = null
let inicioPaso = 0
const progreso = ref(0)
let raf: number | null = null

const reducido = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function irA(i: number) {
  activo.value = (i + pasos.length) % pasos.length
  inicioPaso = performance.now()
  progreso.value = 0
}

function tick(t: DOMHighResTimeStamp) {
  if (!pausado.value && !reducido) {
    const p = (t - inicioPaso) / DURACION
    if (p >= 1) irA(activo.value + 1)
    else progreso.value = p
  } else {
    inicioPaso = t - progreso.value * DURACION
  }
  raf = requestAnimationFrame(tick)
}

function elegir(i: number) {
  irA(i)
  pausado.value = true
}

onMounted(() => {
  inicioPaso = performance.now()
  raf = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  if (raf !== null) cancelAnimationFrame(raf)
  if (timer !== null) clearTimeout(timer)
})

const paso = computed(() => pasos[activo.value])

const ventajas: Ventaja[] = [
  { t: 'Saber quién te debe', d: 'Cuánto, desde cuándo y a quién le toca pagar hoy, en una sola lista.' },
  { t: 'Cobrar sin pena', d: 'El aviso por WhatsApp y el cobro con CoDi le llegan solos a tu cliente. Tú no tienes que pedirle nada.' },
  { t: 'Fiar sin pasarte', d: 'Tú pones el límite de cada cliente y la app lo respeta. Si paga a tiempo, te sugiere subirlo.' },
  { t: 'Cobrar sin efectivo', d: 'Tu cliente paga con CoDi desde la app de su banco. Cada abono queda registrado y le llega su recibo.' },
]
</script>

<template>
  <div class="min-h-dvh overflow-x-clip bg-portada text-portada-texto">
    <!-- Portada estilo cartel: fondo acento, títulos gruesos, CTA en píldora -->
    <section>
      <nav class="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <RouterLink to="/" class="titulo-cartel text-2xl lowercase">{{ marca.nombre }}<span class="text-secondary">.</span></RouterLink>
        <div class="flex items-center gap-1 text-sm font-medium sm:gap-4">
          <a href="#como-funciona" class="hidden px-2 py-1 hover:underline sm:inline">Cómo funciona</a>
          <RouterLink :to="{ name: 'mapa' }" class="inline-flex min-h-11 items-center px-2 hover:underline">Mapa</RouterLink>
          <RouterLink :to="{ name: 'registro' }" class="hidden px-2 py-1 hover:underline sm:inline">Registrar tienda</RouterLink>
          <RouterLink v-if="sesion.tienda" to="/tienda" class="btn btn-sm btn-secondary">Ir a mi tienda</RouterLink>
          <RouterLink v-else :to="{ name: 'entrar' }" class="btn btn-sm btn-contorno">Entrar</RouterLink>
        </div>
      </nav>

      <div class="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-2 md:pb-24 md:pt-10">
        <div class="space-y-6">
          <span class="inline-block rounded-full border-2 border-secondary px-3 py-1 text-secondary text-xs font-bold uppercase tracking-[0.15em]">Para tiendas y misceláneas · CoDi</span>
          <h1 class="titulo-cartel text-[clamp(2.75rem,13vw,4rem)] md:text-6xl lg:text-[4.1rem]">Fía sin perder la cuenta.<br />Cobra sin pena.</h1>
          <p class="max-w-md text-lg font-medium opacity-80">{{ marca.descripcion }}</p>
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
            <RouterLink :to="{ name: 'registro' }" class="btn btn-secondary btn-lg cta px-8">Registrar mi tienda</RouterLink>
            <RouterLink :to="{ name: 'entrar' }" class="btn btn-lg btn-contorno px-8">Ya tengo cuenta</RouterLink>
          </div>
          <p class="text-sm opacity-70"><b>Fiado claro, cobro con CoDi.</b> Tu cliente no instala nada.</p>
        </div>

        <!-- Composición: celular sobre pedestal, esferas pizarra y aro cereza -->
        <div class="escena relative mx-auto h-[30rem] w-full max-w-md" aria-hidden="true">
          <div class="aro"></div>
          <div class="esfera esfera-grande"></div>
          <div class="esfera esfera-chica"></div>
          <div class="capsula"></div>
          <div class="pedestal"></div>
          <div class="telefono absolute left-1/2 top-6 w-52 -translate-x-1/2">
            <div class="pantalla">
              <div class="bg-primary px-3 py-2 text-xs text-primary-content">Abarrotes La Esquina</div>
              <div class="tarjeta px-4 py-1">
                <p class="fila text-lg font-bold">Juan Pérez</p>
                <p class="fila flex justify-between"><span>Debes</span><span class="monto">$765.00</span></p>
                <p class="fila flex justify-between text-sm"><span>Abono CoDi</span><span class="monto text-success">−$100</span></p>
                <p class="fila flex justify-between text-sm"><span>Fiado</span><span class="monto">+$85</span></p>
              </div>
              <div class="p-3"><div class="btn btn-secondary btn-sm w-full">Abonar con CoDi</div></div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Cómo funciona -->
    <section id="como-funciona" class="scroll-mt-16 border-t border-portada-texto/15 py-16">
      <div class="mx-auto max-w-6xl px-4">
        <div class="mb-10 max-w-2xl">
          <p class="text-xs font-bold uppercase tracking-[0.15em] text-secondary">Cómo funciona</p>
          <h2 class="text-3xl font-extrabold md:text-4xl">Del fiado al pago, en cinco pasos</h2>
        </div>

        <div class="grid items-start gap-10 md:grid-cols-[1fr_auto]">
          <!-- Pasos -->
          <ol class="space-y-3" @mouseenter="pausado = true" @mouseleave="pausado = false">
            <li v-for="(p, i) in pasos" :key="p.titulo">
              <button
                class="paso w-full rounded-box border p-4 text-left transition"
                :class="i === activo ? 'border-secondary bg-portada-texto text-portada' : 'border-transparent hover:border-secondary/50'"
                :aria-current="i === activo ? 'step' : undefined"
                @click="elegir(i)"
              >
                <div class="flex items-start gap-4">
                  <span
                    class="flex size-9 shrink-0 items-center justify-center rounded-full font-bold"
                    :class="i === activo ? 'bg-secondary text-secondary-content' : 'border-2 border-secondary text-secondary'"
                  >{{ i + 1 }}</span>
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <h3 class="text-lg font-bold">{{ p.titulo }}</h3>
                      <span class="badge badge-sm badge-outline" :class="p.quien === 'Cliente' ? 'text-secondary' : ''">{{ p.quien }}</span>
                    </div>
                    <p v-show="i === activo" class="mt-1 opacity-80">{{ p.texto }}</p>
                    <div v-if="i === activo && !reducido" class="mt-3 h-1 overflow-hidden rounded-full bg-current/15">
                      <div class="h-full bg-secondary" :style="{ width: (progreso * 100) + '%' }"></div>
                    </div>
                  </div>
                </div>
              </button>
            </li>
          </ol>

          <!-- Celular con la pantalla del paso -->
          <div class="mx-auto md:sticky md:top-24">
            <div class="telefono w-72" role="img" :aria-label="`Pantalla de ejemplo: ${paso.titulo}`">
              <div class="pantalla h-[30rem]">
                <Transition name="pantalla" mode="out-in">
                  <!-- 1. Fiar -->
                  <div v-if="activo === 0" key="0" class="flex h-full flex-col">
                    <div class="bg-primary px-4 py-3 text-sm text-primary-content">Abarrotes La Esquina</div>
                    <div class="space-y-3 p-4">
                      <div class="rounded-box bg-base-100 p-3 ">
                        <div class="flex items-center justify-between"><b>Juan Pérez</b><span class="badge badge-primary badge-sm">Intermedio</span></div>
                        <div class="mt-2 flex items-end justify-between">
                          <div><p class="text-xs text-base-content/60">Debe</p><p class="monto text-2xl font-bold text-primary contador">$780.00</p></div>
                          <div class="text-right"><p class="text-xs text-base-content/60">Le quedan</p><p class="monto font-bold">$220.00</p></div>
                        </div>
                      </div>
                      <div class="rounded-box bg-base-100 p-3 ">
                        <p class="text-sm font-semibold">¿Cuánto se lleva?</p>
                        <div class="input input-sm mt-1 w-full"><span class="escribiendo monto">$ 85.00</span></div>
                        <div class="btn btn-primary btn-sm mt-3 w-full">Anotar fiado</div>
                      </div>
                      <div class="alert alert-success py-2 text-sm aparece">Anotado: $85.00</div>
                      <div class="alert alert-error py-2 text-xs aparece-tarde">Si fueran $300: "Pasa el límite. Le quedan $220.00."</div>
                    </div>
                  </div>

                  <!-- 2. WhatsApp -->
                  <div v-else-if="activo === 1" key="1" class="flex h-full flex-col bg-base-300/60">
                    <div class="bg-success px-4 py-3 text-sm text-success-content">WhatsApp · Abarrotes La Esquina</div>
                    <div class="flex-1 space-y-3 p-4">
                      <div class="burbuja aparece">
                        Hola Juan, te anotamos <b>$85.00</b> (Refresco y pan). Ahora debes <b>$865.00</b>. Tu cuenta:
                        <span class="text-primary underline">{{ marca.nombre.toLowerCase() }}.app/c/Ko8W…</span>
                      </div>
                      <div class="tarjeta rounded-box px-4 py-1 aparece-tarde">
                        <p class="fila flex justify-between"><span>Debes</span><span class="monto text-primary">$865.00</span></p>
                        <p class="fila flex justify-between text-sm"><span>Próximo pago</span><span>sáb 12</span></p>
                      </div>
                    </div>
                  </div>

                  <!-- 3. QR -->
                  <div v-else-if="activo === 2" key="2" class="flex h-full flex-col">
                    <div class="bg-primary px-4 py-3 text-sm text-primary-content">Cobro a Juan Pérez</div>
                    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center">
                      <p class="monto text-3xl font-extrabold text-primary">$100.00</p>
                      <span class="badge badge-info gap-1"><span class="loading loading-ring loading-xs"></span>Esperando pago</span>
                      <div class="aparece rounded-box border border-base-300 bg-base-100 p-2"><QrcodeVue value="CODI-EJEMPLO|Abarrotes La Esquina|100.00" :size="150" level="M" :foreground="marca.colores.tinta" :background="marca.colores.fondo" render-as="svg" /></div>
                      <p class="text-xs text-base-content/70">Que lo escanee con la app de su banco (CoDi)</p>
                    </div>
                  </div>

                  <!-- 4. Pagado en las dos pantallas -->
                  <div v-else-if="activo === 3" key="3" class="flex h-full flex-col">
                    <div class="bg-primary px-4 py-3 text-sm text-primary-content">Cobro a Juan Pérez</div>
                    <div class="flex flex-col items-center gap-2 p-5 text-center">
                      <div class="palomita flex size-16 items-center justify-center rounded-full bg-success text-3xl text-success-content">✓</div>
                      <p class="text-xl font-bold text-success">¡Pago recibido!</p>
                      <p>Ahora debe <b class="monto">$765.00</b></p>
                    </div>
                    <div class="mx-4 mt-auto mb-4">
                      <p class="mb-1 text-xs text-base-content/60">Mientras, en el celular de Juan:</p>
                      <div class="tarjeta rounded-box px-4 py-1 aparece">
                        <p class="fila flex justify-between"><span>Debes</span><span class="monto text-primary">$765.00</span></p>
                        <p class="fila flex justify-between text-sm"><span>Abono CoDi</span><span class="monto text-success">−$100</span></p>
                      </div>
                    </div>
                  </div>

                  <!-- 5. Cobro automático, en el celular del cliente -->
                  <div v-else key="4" class="flex h-full flex-col bg-base-300/60">
                    <div class="bg-success px-4 py-3 text-sm text-success-content">WhatsApp · Abarrotes La Esquina</div>
                    <div class="flex-1 space-y-3 p-4">
                      <div class="burbuja aparece">
                        Hola Pedro, hoy te toca abonar. Te enviamos un cobro CoDi por <b>$425.00</b> a la app de tu banco; apruébalo antes de las 11:00.
                      </div>
                      <div class="tarjeta rounded-box p-4 aparece-tarde">
                        <p class="text-xs text-base-content/60">App de su banco</p>
                        <p class="mt-1 font-bold">Solicitud de cobro CoDi</p>
                        <p class="text-sm text-base-content/70">Abarrotes La Esquina</p>
                        <div class="mt-2 flex items-center justify-between">
                          <span class="monto text-xl font-bold">$425.00</span>
                          <span class="btn btn-secondary btn-xs">Aprobar</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </Transition>
              </div>
            </div>
            <div class="mt-4 flex justify-center gap-2">
              <button class="btn btn-circle btn-sm btn-contorno" aria-label="Paso anterior" @click="elegir(activo - 1)">‹</button>
              <button class="btn btn-sm btn-contorno" @click="pausado = !pausado">{{ pausado ? 'Reproducir' : 'Pausar' }}</button>
              <button class="btn btn-circle btn-sm btn-contorno" aria-label="Paso siguiente" @click="elegir(activo + 1)">›</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Ventajas -->
    <section class="border-t border-portada-texto/15"><div class="mx-auto max-w-6xl px-4 py-16">
      <h2 class="mb-8 text-3xl font-extrabold">Con {{ marca.nombre }} puedes…</h2>
      <div class="grid gap-4 sm:grid-cols-2">
        <div v-for="v in ventajas" :key="v.t" class="rounded-box bg-portada-texto p-6 text-portada">
          <p class="titulo text-xl font-extrabold">{{ v.t }}</p>
          <p class="mt-2 opacity-80">{{ v.d }}</p>
        </div>

        <!-- Google Wallet -->
        <div class="flex flex-col gap-4 rounded-box border-2 border-secondary p-6 sm:col-span-2 sm:flex-row sm:items-center">
          <div class="pase shrink-0" aria-hidden="true">
            <p class="text-[0.6rem] font-bold uppercase tracking-widest opacity-70">Abarrotes La Esquina</p>
            <p class="titulo mt-1 text-lg font-extrabold">Juan Pérez</p>
            <p class="mt-3 text-[0.6rem] uppercase opacity-70">Saldo</p>
            <p class="monto titulo text-2xl font-extrabold">$765.00</p>
            <p class="mt-1 text-[0.6rem] opacity-70">Intermedio · Paga el sáb 21</p>
          </div>
          <div class="flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="titulo text-xl font-extrabold">Su saldo en Google Wallet</p>
            </div>
            <p class="mt-2 opacity-80">Tu cliente guarda su {{ marca.tarjeta }} como un pase en su celular, junto a sus tarjetas: ve su saldo, su nivel y cuándo le toca pagar, y abona con CoDi desde ahí. Se actualiza solo con cada fiado y cada abono.</p>
          </div>
        </div>
      </div>
      </div>
    </section>

    <!-- Cierre -->
    <section class="border-t border-portada-texto/15 py-14">
      <div class="mx-auto flex max-w-3xl flex-col items-center gap-5 px-4 text-center">
        <h2 class="text-3xl font-extrabold">Pasa tu cuaderno al celular</h2>
        <p class="text-lg opacity-90">Registra tu tienda, da de alta a tus clientes y cóbrales con CoDi.</p>
        <div class="flex flex-col gap-3 sm:flex-row">
          <RouterLink :to="{ name: 'registro' }" class="btn btn-secondary btn-lg">Registrar mi tienda</RouterLink>
          <RouterLink :to="{ name: 'entrar' }" class="btn btn-lg btn-contorno">Ya tengo cuenta</RouterLink>
        </div>
      </div>
    </section>

    <footer class="border-t border-portada-texto/15 py-8 text-center text-sm opacity-60">
      {{ marca.nombre }} · Hecho para el hackatón de Pey · Todos los pagos pasan por CoDi ·
      <RouterLink :to="{ name: 'privacidad' }" class="underline underline-offset-2">Aviso de privacidad</RouterLink>
    </footer>
  </div>
</template>

<style scoped>
.pase {
  width: 11rem;
  border-radius: 1rem;
  padding: 1rem;
  background: var(--marca-secundario);
  color: var(--marca-secundario-texto);
}

.btn-contorno {
  background: transparent;
  color: var(--marca-portada-texto);
  border: 2px solid var(--marca-secundario);
  box-shadow: none;
}
.btn-contorno:hover {
  background: var(--marca-secundario);
  color: var(--marca-secundario-texto);
  border-color: var(--marca-secundario);
}


/* Escena 3D de adorno: esferas en el color primario, aro en el secundario. */
.esfera, .capsula, .pedestal {
  position: absolute;
  background: var(--marca-portada-figura);
}
.esfera { border-radius: 50%; }
.esfera-grande { width: 7.5rem; height: 7.5rem; left: 0; bottom: 2.5rem; animation: flota 7s ease-in-out infinite; }
.esfera-chica { width: 3.5rem; height: 3.5rem; right: 1.5rem; top: 1rem; animation: flota 5s ease-in-out infinite reverse; }
.capsula { width: 7rem; height: 3.2rem; border-radius: 999px; right: 0; bottom: 3rem; transform: rotate(-18deg); }
.pedestal { width: 15rem; height: 3rem; border-radius: 50%; left: 50%; bottom: 0.5rem; transform: translateX(-50%); }
.aro {
  position: absolute;
  width: 21rem; height: 21rem;
  left: 50%; top: 50%;
  transform: translate(-50%, -54%);
  border-radius: 50%;
  border: 0.9rem solid var(--marca-secundario);
  animation: gira 14s linear infinite;
}
.escena .telefono { z-index: 2; }

.telefono {
  border-radius: 2.2rem;
  padding: 0.6rem;
  background: var(--marca-tinta);
  outline: 2px solid var(--marca-secundario);
}
.pantalla {
  overflow: hidden;
  color: var(--marca-tinta);
  border-radius: 1.7rem;
  background: var(--marca-fondo);
}

.burbuja {
  max-width: 90%;
  border-radius: 1rem 1rem 1rem 0.25rem;
  background: var(--marca-fondo);
  padding: 0.75rem;
  font-size: 0.85rem;
}

.palomita { animation: pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) both; }
.aparece { animation: sube 0.5s ease 0.35s both; }
.aparece-tarde { animation: sube 0.5s ease 1.2s both; }
.escribiendo {
  display: inline-block;
  overflow: hidden;
  white-space: nowrap;
  animation: escribe 0.9s steps(8) both;
}

.pantalla-enter-active,
.pantalla-leave-active { transition: opacity 0.25s ease, transform 0.25s ease; }
.pantalla-enter-from { opacity: 0; transform: translateX(12px); }
.pantalla-leave-to { opacity: 0; transform: translateX(-12px); }

@keyframes flota { 50% { transform: translateY(-8px); } }
@keyframes gira { to { transform: translate(-50%, -54%) rotate(360deg); } }
@keyframes sube { from { opacity: 0; transform: translateY(8px); } }
@keyframes pop { from { transform: scale(0.3); opacity: 0; } }
@keyframes escribe { from { width: 0; } to { width: 100%; } }

@media (prefers-reduced-motion: reduce) {
  .esfera, .aro, .palomita, .aparece, .aparece-tarde, .escribiendo { animation: none; }
}
</style>
