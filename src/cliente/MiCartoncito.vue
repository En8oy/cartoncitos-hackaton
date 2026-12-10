<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { useCartoncito } from '../composables/useCartoncito'
import { pesos, pesosAbs, aCentavos, aPesosInput } from '../lib/dinero'
import { fechaCorta, fechaDia, frecuencias, segundosHasta, cuentaRegresiva } from '../lib/fechas'
import { marca } from '../config/marca'
import { walletDisponible, walletLink, guardarConsentimiento, type AccionConsentimiento } from '../lib/api'
import Aviso from '../componentes/Aviso.vue'
import Cargando from '../componentes/Cargando.vue'
import CampoMonto from '../componentes/CampoMonto.vue'
import QrCobro from '../componentes/QrCobro.vue'
import { celebrarPago } from '../lib/confeti'
import { sonidoPago, desbloquearAudio } from '../lib/sonidos'
import type { CanalCobro, CartoncitoPublico, Consentimiento, Frecuencia, TipoMovimiento } from '../types/dominio'

const props = defineProps<{ token: string }>()
const router = useRouter()
// Cobro que se está mostrando; si llega su pago por tiempo real, se celebra.
const ultimoCobroVisto = ref<string | null>(null)
const recienPagado = ref(0)
const { datos, cargando, error, codigoError, cobroEnCurso, cargar, abonar, elegirFrecuencia, ahora } =
  useCartoncito(() => props.token, {
    alActualizar: (p) => {
      if (p.cobro_id && p.cobro_id === ultimoCobroVisto.value) {
        recienPagado.value = Date.now()
        celebrarPago()
        sonidoPago()
      }
    },
  })
watch(cobroEnCurso, (c) => { if (c) ultimoCobroVisto.value = c.id })
const segundosCobro = computed(() => segundosHasta(cobroEnCurso.value?.expira_at, ahora.value))
const pagoReciente = computed(() => !cobroEnCurso.value && recienPagado.value && ahora.value - recienPagado.value < 20000)
const folio = (n: number | null | undefined) => (n ? String(n).padStart(6, '0') : '')

const saldo = computed(() => datos.value?.saldo_centavos ?? 0)
const cliente = computed<Partial<CartoncitoPublico['cliente']>>(() => datos.value?.cliente || {})

// ---- Consentimiento ----
const consentimiento = computed<Consentimiento>(() => datos.value?.consentimiento || { confirmado: true, recordatorios: true })
const guardandoConsent = ref<AccionConsentimiento | ''>('')
const errorConsent = ref('')
async function responder(accion: AccionConsentimiento) {
  errorConsent.value = ''
  guardandoConsent.value = accion
  try {
    const r = await guardarConsentimiento(props.token, accion)
    // Solo se puede responder con el cartoncito cargado (v-else del template).
    if (datos.value) datos.value = { ...datos.value, consentimiento: r.consentimiento }
  } catch (e) {
    errorConsent.value = e instanceof Error ? e.message : String(e)
  } finally {
    guardandoConsent.value = ''
  }
}

// ---- Google Wallet ----
const walletListo = ref(false)
const abriendoWallet = ref(false)
const errorWallet = ref('')
onMounted(async () => {
  try {
    walletListo.value = !!(await walletDisponible(props.token))?.disponible
  } catch {
    walletListo.value = false
  }
})
async function agregarAWallet() {
  errorWallet.value = ''
  abriendoWallet.value = true
  try {
    const { link } = await walletLink(props.token)
    window.location.href = link
  } catch (e) {
    errorWallet.value = e instanceof Error ? e.message : String(e)
    abriendoWallet.value = false
  }
}

// ---- Abonar ----
const dlgAbonar = ref<HTMLDialogElement | null>(null)
const monto = ref('')
const errorAbono = ref('')
const creando = ref(false)
function abrirAbonar() {
  desbloquearAudio()
  errorAbono.value = ''
  monto.value = aPesosInput(Math.max(saldo.value, 0))
  dlgAbonar.value?.showModal()
}
const canalAbono = ref<CanalCobro>('qr')
async function enviarAbono() {
  errorAbono.value = ''
  const c = aCentavos(monto.value)
  if (!c || c < 1) return (errorAbono.value = 'El mínimo es de $0.01.')
  if (c > saldo.value) return (errorAbono.value = `No puede ser mayor a lo que debes (${pesos(saldo.value)}).`)
  creando.value = true
  try {
    const cobro = await abonar(c, canalAbono.value)
    dlgAbonar.value?.close()
    router.push({ name: 'pago-cliente', params: { token: props.token, id: cobro.id } })
  } catch (e) {
    errorAbono.value = e instanceof Error ? e.message : String(e)
    if (e && typeof e === 'object' && 'codigo' in e && e.codigo === 'COBRO_EN_CURSO') cargar()
  } finally {
    creando.value = false
  }
}

// ---- Frecuencia ----
const guardandoFrec = ref<Frecuencia | ''>('')
const errorFrec = ref('')
async function cambiarFrecuencia(f: Frecuencia) {
  if (f === cliente.value.frecuencia_pago) return
  errorFrec.value = ''
  guardandoFrec.value = f
  try {
    await elegirFrecuencia(f)
  } catch (e) {
    errorFrec.value = e instanceof Error ? e.message : String(e)
  } finally {
    guardandoFrec.value = ''
  }
}

const concepto: Record<TipoMovimiento, string> = { fiado: 'Fiado', abono: 'Abono CoDi', ajuste: 'Corrección' }
</script>

<template>
  <div class="min-h-dvh bg-base-200/60 px-4 py-5">
    <main class="mx-auto flex w-full max-w-md flex-col gap-4 lg:max-w-6xl">
      <Cargando v-if="cargando" />

      <div v-else-if="!datos" class="flex flex-col items-center gap-4 py-16 text-center">
        <h1 class="text-2xl font-bold">{{ codigoError === 'NO_ENCONTRADO' ? 'Este link ya no es válido' : 'No pudimos abrir tu ' + marca.tarjeta }}</h1>
        <p class="text-base-content/70">
          {{ codigoError === 'NO_ENCONTRADO' ? 'Pídele a tu tienda que te mande el link nuevo.' : error }}
        </p>
        <button v-if="codigoError !== 'NO_ENCONTRADO'" class="btn btn-primary" @click="cargar">Intentar de nuevo</button>
      </div>

      <template v-else>
        <!-- Primera vez: el cliente confirma -->
        <section v-if="!consentimiento.confirmado" class="consentimiento-cliente">
          <p class="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em]">
            <span class="size-2 bg-secondary"></span>Antes de empezar
          </p>
          <p class="titulo mt-2 text-xl font-extrabold">{{ datos.tienda?.nombre }} te registró para llevar tu cuenta aquí.</p>
          <p class="mt-2 text-sm opacity-80">
            Aquí ves tu saldo y abonas con CoDi. ¿Aceptas también recibir recordatorios por WhatsApp o SMS cuando se acerca tu día de pago?
            <RouterLink :to="{ name: 'privacidad' }" class="font-semibold underline underline-offset-2">Aviso de privacidad</RouterLink>
          </p>
          <div class="mt-4 flex flex-col gap-2 sm:flex-row">
            <button class="btn btn-secondary sm:flex-1" :disabled="!!guardandoConsent" @click="responder('confirmar')">
              <span v-if="guardandoConsent === 'confirmar'" class="loading loading-spinner loading-sm"></span>
              Sí, acepto
            </button>
            <button class="btn btn-ghost border-2 border-current sm:flex-1" :disabled="!!guardandoConsent" @click="responder('retirar')">
              <span v-if="guardandoConsent === 'retirar'" class="loading loading-spinner loading-sm"></span>
              Sin recordatorios
            </button>
          </div>
          <Aviso :texto="errorConsent" class="mt-3" />
        </section>

        <div class="escritorio">
        <!-- Columna izquierda: saldo y pago -->
        <div class="columna">
        <!-- Encabezado: tienda + saldo -->
        <header class="saldo-hero">
          <div class="flex items-baseline justify-between gap-3">
            <p class="truncate text-sm font-bold opacity-80">{{ datos.tienda?.nombre }}</p>
            <span class="shrink-0 text-xs font-bold uppercase tracking-[0.15em] text-secondary">{{ marca.tarjetaMi }}</span>
          </div>
          <p class="titulo mt-6 text-lg font-extrabold">{{ cliente.nombre }}</p>
          <p class="text-xs font-bold uppercase tracking-[0.15em] opacity-60">{{ cliente.nivel }}</p>
          <p class="mt-6 text-sm font-bold uppercase tracking-[0.15em] opacity-70">{{ saldo >= 0 ? 'Debes' : 'Saldo a favor' }}</p>
          <p class="monto titulo-cartel text-[clamp(2.5rem,14vw,3.75rem)]" :class="saldo < 0 ? 'text-success' : ''">{{ pesosAbs(saldo) }}</p>
          <div class="mt-5 flex flex-wrap gap-2 text-sm">
            <span v-if="saldo > 0" class="chip">Próximo pago · {{ fechaCorta(cliente.proxima_fecha_pago) }}</span>
            <span v-if="(cliente.dias_atraso ?? 0) > 0" class="chip chip-alerta">
              {{ cliente.dias_atraso }} {{ cliente.dias_atraso === 1 ? 'día' : 'días' }} de atraso
            </span>
            <span v-if="saldo <= 0" class="chip">Estás al corriente</span>
          </div>
        </header>

        <Aviso v-if="error" tipo="warning" :texto="error" :reintentar="cargar" />

        <!-- Pago recién recibido -->
        <Transition name="pagina">
          <section v-if="pagoReciente" class="caja-pagado">
            <p class="titulo text-xl font-extrabold">¡Pago recibido!</p>
            <p class="text-sm opacity-80">Tu abono ya se aplicó y tu saldo está actualizado.</p>
          </section>
        </Transition>

        <!-- Cobro pendiente: el QR se ve aquí mismo, venga de la tienda o del cliente -->
        <Transition name="pagina" mode="out-in">
          <section v-if="cobroEnCurso" key="cobro" class="caja-cobro">
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.15em]">
                  <span class="punto-vivo"></span>
                  {{ cobroEnCurso.origen === 'tienda' ? 'La tienda te está cobrando' : 'Tu abono está listo' }}
                </p>
                <p class="monto titulo-cartel mt-1 text-4xl">{{ pesos(cobroEnCurso.monto_centavos) }}</p>
                <p v-if="cobroEnCurso.folio" class="text-xs font-bold uppercase tracking-[0.15em] opacity-60">Folio {{ folio(cobroEnCurso.folio) }}</p>
              </div>
              <div v-if="segundosCobro !== null" class="text-right">
                <p class="text-xs font-bold uppercase tracking-[0.15em] opacity-60">Vence en</p>
                <p class="monto titulo text-2xl font-extrabold">{{ cuentaRegresiva(segundosCobro) }}</p>
              </div>
            </div>
            <div class="mt-4 flex justify-center">
              <QrCobro :cobro="cobroEnCurso" :tamano="220" />
            </div>
            <ol class="pasos mt-4">
              <li><span>Abre la app de tu banco y entra a <b>CoDi</b> o <b>Cobro digital</b>.</span></li>
              <li><span>Escanea este código desde otro celular, o toma captura y súbela.</span></li>
              <li><span>Confirma el pago. Tu saldo baja solo, aquí mismo.</span></li>
            </ol>
          </section>

          <p v-else-if="saldo >= 1 && datos?.pagos_activos === false" key="sin-pagos" class="rounded-box border-2 border-base-300 bg-base-100 p-5 text-center">
            <b>Muy pronto podrás abonar aquí.</b><br />
            <span class="text-sm opacity-75">Tu tienda está activando sus pagos con CoDi. Mientras, aquí ves tu cuenta al día.</span>
          </p>

          <button v-else-if="saldo >= 1" key="abonar" class="btn btn-secondary btn-lg h-16 w-full text-lg" @click="abrirAbonar">
            Abonar con CoDi
          </button>
        </Transition>

        </div>

        <!-- Columna derecha: historial y preferencias -->
        <div class="columna">
        <!-- Movimientos -->
        <section class="caja caja-movs">
          <h2 class="etiqueta">Movimientos</h2>
          <p v-if="!datos.movimientos?.length" class="py-3 opacity-70">Sin movimientos todavía.</p>
          <TransitionGroup tag="ul" name="lista" class="lista-movs mt-1">
            <li v-for="m in datos.movimientos" :key="m.id" class="mov">
              <span class="icono-mov" :class="m.tipo === 'fiado' ? 'icono-fiado' : 'icono-abono'">{{ m.tipo === 'fiado' ? '+' : '−' }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ m.nota || concepto[m.tipo] || m.tipo }}</span>
                <span class="block text-xs opacity-60">{{ fechaDia(m.created_at) }} · {{ concepto[m.tipo] }}</span>
              </span>
              <span class="monto font-bold" :class="m.tipo === 'fiado' ? '' : 'text-success'">
                {{ m.tipo === 'fiado' ? '+' : '−' }}{{ pesos(m.monto_centavos) }}
              </span>
            </li>
          </TransitionGroup>
        </section>

        <div class="fila-prefs">
        <!-- Frecuencia -->
        <section class="caja">
          <h2 class="etiqueta">¿Cada cuándo quieres pagar?</h2>
          <div class="mt-3 grid grid-cols-3 gap-2">
            <button
              v-for="(texto, f) in frecuencias"
              :key="f"
              class="opcion-frec"
              :class="{ 'opcion-frec-activa': cliente.frecuencia_pago === f }"
              :disabled="!!guardandoFrec"
              @click="cambiarFrecuencia(f)"
            >
              <span v-if="guardandoFrec === f" class="loading loading-spinner loading-xs"></span>
              {{ texto.replace('Cada ', '') }}
            </button>
          </div>
          <Aviso :texto="errorFrec" class="mt-2" />
        </section>

        <!-- Google Wallet -->
        <div v-if="walletListo" class="bloque-wallet flex flex-col items-center gap-2">
          <button
            class="btn btn-lg w-full border-0 bg-black text-white hover:bg-black/85"
            :disabled="abriendoWallet"
            @click="agregarAWallet"
          >
            <span v-if="abriendoWallet" class="loading loading-spinner"></span>
            <svg v-else viewBox="0 0 24 24" class="size-6" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M2 10h20" stroke="currentColor" stroke-width="2" />
            </svg>
            Agregar a Google Wallet
          </button>
          <p class="text-center text-xs opacity-60">Guarda tu saldo junto a tus tarjetas. Se actualiza solo.</p>
          <Aviso :texto="errorWallet" />
        </div>
        </div>

        <!-- Recordatorios: el cliente decide -->
        <div v-if="consentimiento.confirmado" class="flex flex-col items-center gap-1 text-center text-sm">
          <template v-if="consentimiento.recordatorios">
            <span class="opacity-70">Recibes recordatorios por WhatsApp o SMS.</span>
            <button class="font-semibold underline underline-offset-2" :disabled="!!guardandoConsent" @click="responder('retirar')">Ya no quiero recordatorios</button>
          </template>
          <template v-else>
            <span class="opacity-70">No recibes recordatorios.</span>
            <button class="font-semibold underline underline-offset-2" :disabled="!!guardandoConsent" @click="responder('reactivar')">Volver a recibirlos</button>
          </template>
          <Aviso :texto="errorConsent" />
        </div>

        <p class="text-center text-xs opacity-60">
          <RouterLink :to="{ name: 'privacidad' }" class="underline underline-offset-2">Aviso de privacidad</RouterLink> ·
          Este link es personal: quien lo tenga puede ver tu saldo. Si se compartió por error, pide a tu tienda uno nuevo.
        </p>
        </div>
        </div>
      </template>
    </main>

    <dialog ref="dlgAbonar" class="modal modal-bottom sm:modal-middle">
      <form class="modal-box flex flex-col gap-3" @submit.prevent="enviarAbono">
        <h3 class="text-lg font-bold">Abonar con CoDi</h3>
        <CampoMonto v-model="monto" etiqueta="¿Cuánto quieres abonar?" :ayuda="`Debes ${pesos(saldo)}. Mínimo $0.01.`" />
        <p class="text-xs font-extrabold uppercase tracking-[0.15em] opacity-70">¿Cómo quieres pagar?</p>
        <div class="grid grid-cols-2 gap-2">
          <label class="opcion-pago" :class="{ 'opcion-activa': canalAbono === 'celular' }">
            <input v-model="canalAbono" type="radio" value="celular" class="sr-only" />
            <span class="font-bold">A mi celular</span>
            <span class="text-xs opacity-70">Te llega la solicitud a la app de tu banco</span>
          </label>
          <label class="opcion-pago" :class="{ 'opcion-activa': canalAbono === 'qr' }">
            <input v-model="canalAbono" type="radio" value="qr" class="sr-only" />
            <span class="font-bold">Con QR</span>
            <span class="text-xs opacity-70">Lo escaneas desde otro celular</span>
          </label>
        </div>
        <Aviso :texto="errorAbono" />
        <div class="modal-action mt-0">
          <button type="button" class="btn" @click="dlgAbonar?.close()">Cerrar</button>
          <button type="submit" class="btn btn-secondary" :disabled="creando">
            <span v-if="creando" class="loading loading-spinner"></span>
            {{ canalAbono === 'celular' ? 'Enviar a mi celular' : 'Mostrar QR' }}
          </button>
        </div>
      </form>
      <form method="dialog" class="modal-backdrop"><button>cerrar</button></form>
    </dialog>
  </div>
</template>

<style scoped>
.escritorio,
.columna {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.fila-prefs {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
@media (min-width: 1024px) {
  .escritorio {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    align-items: start;
  }
  .fila-prefs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
  }
  .bloque-wallet {
    justify-content: center;
    border: 2px solid var(--marca-borde);
    border-radius: var(--marca-radio-caja);
    padding: 1.25rem;
  }
  /* El historial se desplaza dentro de su caja, no la página */
  .lista-movs {
    max-height: 16rem;
    overflow-y: auto;
    padding-right: 0.25rem;
  }
}
.saldo-hero {
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
  border-radius: var(--marca-radio-caja);
  padding: 1.5rem;
}
.chip {
  border: 2px solid color-mix(in oklab, var(--marca-portada-texto) 35%, transparent);
  border-radius: 999px;
  padding: 0.2rem 0.75rem;
  font-weight: 700;
}
.chip-alerta {
  border-color: var(--marca-secundario);
  color: var(--marca-secundario);
}
.caja {
  background: var(--marca-tarjeta);
  border: 2px solid var(--marca-borde);
  border-radius: var(--marca-radio-caja);
  padding: 1.25rem;
  color: var(--marca-tinta);
}
.caja-cobro {
  background: var(--marca-tarjeta);
  border: 3px solid var(--marca-secundario);
  border-radius: var(--marca-radio-caja);
  padding: 1.25rem;
  color: var(--marca-tinta);
}
.caja-pagado {
  border: 2px solid var(--color-success);
  background: color-mix(in oklab, var(--color-success) 12%, var(--marca-tarjeta));
  border-radius: var(--marca-radio-caja);
  padding: 1rem 1.25rem;
  color: var(--marca-tinta);
}
.etiqueta {
  font-size: 0.75rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.15em;
  opacity: 0.7;
}
.punto-vivo {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 999px;
  background: var(--marca-secundario);
  animation: latido 1.2s ease-in-out infinite;
}
@keyframes latido {
  50% { opacity: 0.3; }
}
.pasos {
  counter-reset: paso;
  display: grid;
  gap: 0.5rem;
  font-size: 0.875rem;
}
.pasos li {
  counter-increment: paso;
  display: flex;
  gap: 0.6rem;
}
.pasos li::before {
  content: counter(paso);
  flex-shrink: 0;
  width: 1.4rem;
  height: 1.4rem;
  border-radius: 999px;
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
  font-size: 0.75rem;
  font-weight: 800;
  display: grid;
  place-items: center;
}
.mov {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0;
  border-bottom: 1px solid var(--marca-borde);
}
.mov:last-child {
  border-bottom: 0;
}
.icono-mov {
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  display: grid;
  place-items: center;
  font-weight: 800;
}
.icono-fiado {
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
}
.icono-abono {
  background: color-mix(in oklab, var(--color-success) 18%, var(--marca-tarjeta));
  color: var(--color-success);
}
.opcion-frec {
  border: 2px solid var(--marca-borde);
  border-radius: 999px;
  padding: 0.6rem 0.25rem;
  font-weight: 700;
  cursor: pointer;
}
.opcion-frec-activa {
  background: var(--marca-portada);
  border-color: var(--marca-portada);
  color: var(--marca-portada-texto);
}
@media (prefers-reduced-motion: reduce) {
  .punto-vivo { animation: none; }
}
.consentimiento-cliente {
  border: 2px solid var(--marca-secundario);
  border-radius: var(--marca-radio-caja);
  padding: 1.25rem;
  background: var(--marca-caja);
}
.opcion-pago {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  cursor: pointer;
  border: 2px solid var(--marca-borde);
  border-radius: 1rem;
  padding: 0.75rem;
}
.opcion-activa {
  border-color: var(--marca-secundario);
  background: color-mix(in oklab, var(--marca-secundario) 12%, var(--marca-tarjeta));
}
</style>
