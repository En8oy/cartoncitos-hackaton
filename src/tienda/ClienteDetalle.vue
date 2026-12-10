<script setup lang="ts">
import { ref, computed, onMounted, inject } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { useCliente } from '../composables/useCliente'
import { useNiveles } from '../composables/useNiveles'
import { useReloj } from '../composables/useReloj'
import { pesos, pesosAbs, aCentavos } from '../lib/dinero'
import { fechaHora, fechaCorta, minutosDesde } from '../lib/fechas'
import { telefonoBonito } from '../lib/telefono'
import { linkCliente } from '../lib/enlaces'
import { marca } from '../config/marca'
import type { Movimiento, TipoMovimiento } from '../types/dominio'
import Aviso from '../componentes/Aviso.vue'
import Cargando from '../componentes/Cargando.vue'
import CampoMonto from '../componentes/CampoMonto.vue'
import CampoMarca from '../componentes/CampoMarca.vue'
import VerificarTelefono from '../componentes/VerificarTelefono.vue'

const props = defineProps<{ id: string }>()
const router = useRouter()
const ahora = useReloj(15000)
const abrirFiar = inject<(id?: string | null) => void>('abrirFiar', () => {})
const abrirCobrarGeneral = inject<(id?: string | null) => void>('abrirCobrar', () => {})

const {
  fila, cliente, movimientos, cobroPendiente, recibos, cargando, error, cargar,
  cancelarFiado, ajustar, cambiarNivel, regenerarLink, archivar, cobrar,
} = useCliente(() => props.id)
const { niveles, cargar: cargarNiveles } = useNiveles()
onMounted(cargarNiveles)

const archivado = computed(() => cliente.value && !cliente.value.activo)
// Mensaje que salió por cada movimiento: recibo del abono o aviso del fiado.
const estadoMensaje: Record<string, string> = {
  pendiente: 'en cola', enviado: 'enviado', entregado: 'entregado', fallido: 'no salió',
}
const verificando = ref(false)
function telefonoConfirmado(fecha: string, cartoncito: boolean) {
  if (cliente.value) cliente.value.telefono_verificado_at = fecha
  verificando.value = false
  avisar(cartoncito ? `Teléfono confirmado. Ya le mandamos su ${marca.tarjeta}.` : 'Teléfono confirmado.')
}
const saldo = computed(() => fila.value?.saldo_centavos ?? 0)
const token = computed(() => fila.value?.token_publico || cliente.value?.token_publico)

const mensaje = ref('')
const mensajeError = (e: unknown) => (e instanceof Error ? e.message : String(e))

type TipoAviso = 'success' | 'error' | 'warning' | 'info'
const mensajeTipo = ref<TipoAviso>('success')
function avisar(texto: string, tipo: TipoAviso = 'success') {
  mensaje.value = texto
  mensajeTipo.value = tipo
  if (tipo === 'success') setTimeout(() => mensaje.value === texto && (mensaje.value = ''), 4000)
}

// ---- Cancelar fiado ----
const cancelable = (m: Movimiento) => m.tipo === 'fiado' && minutosDesde(m.created_at, ahora.value) < 10
async function cancelar(m: Movimiento) {
  if (!confirm(`¿Cancelar el fiado de ${pesos(m.monto_centavos)}?`)) return
  try {
    await cancelarFiado(m.id)
    avisar('Fiado cancelado.')
  } catch (e) {
    avisar(mensajeError(e), 'error')
  }
}

// ---- Cobrar ----
const dlgCobrar = ref<HTMLDialogElement | null>(null)
const cobroMonto = ref('')
const cobroError = ref('')
const cobrando = ref(false)
async function enviarCobro() {
  cobroError.value = ''
  const c = aCentavos(cobroMonto.value)
  if (!c || c < 1) return (cobroError.value = 'El monto mínimo es de $0.01.')
  if (c > saldo.value) return (cobroError.value = `No puede ser mayor al saldo (${pesos(saldo.value)}).`)
  cobrando.value = true
  try {
    const cobro = await cobrar(c)
    dlgCobrar.value?.close()
    router.push({ name: 'cobro', params: { id: cobro.id } })
  } catch (e) {
    cobroError.value = mensajeError(e)
  } finally {
    cobrando.value = false
  }
}

// ---- Ajuste ----
const dlgAjuste = ref<HTMLDialogElement | null>(null)
const ajusteMonto = ref('')
const ajusteNota = ref('')
const ajusteVisible = ref(true)
const ajusteError = ref('')
const ajustando = ref(false)
function abrirAjuste() {
  ajusteError.value = ''
  ajusteMonto.value = ''
  ajusteNota.value = ''
  dlgAjuste.value?.showModal()
}
async function enviarAjuste() {
  ajusteError.value = ''
  const c = aCentavos(ajusteMonto.value)
  if (!c || c <= 0) return (ajusteError.value = 'Escribe un monto válido.')
  if (!ajusteNota.value.trim()) return (ajusteError.value = 'Escribe por qué haces el ajuste.')
  ajustando.value = true
  try {
    await ajustar({ monto_centavos: c, nota: ajusteNota.value, nota_visible: ajusteVisible.value })
    dlgAjuste.value?.close()
    avisar(`Ajuste de ${pesos(c)} registrado.`)
  } catch (e) {
    ajusteError.value = mensajeError(e)
  } finally {
    ajustando.value = false
  }
}

// ---- Nivel ----
const nivelElegido = ref('')
const cambiandoNivel = ref(false)
async function guardarNivel() {
  if (!nivelElegido.value || nivelElegido.value === fila.value?.nivel_id) return
  cambiandoNivel.value = true
  try {
    await cambiarNivel(nivelElegido.value)
    nivelElegido.value = ''
    avisar('Nivel actualizado.')
  } catch (e) {
    avisar(mensajeError(e), 'error')
  } finally {
    cambiandoNivel.value = false
  }
}
const nivelSiguiente = computed(() => {
  const o = fila.value?.nivel_orden
  if (o === undefined) return null
  return niveles.value.filter((n) => n.orden > o).sort((a, b) => a.orden - b.orden)[0] || null
})
async function subirNivel() {
  if (!nivelSiguiente.value) return
  nivelElegido.value = nivelSiguiente.value.id
  await guardarNivel()
}

// ---- Link ----
async function copiarLink() {
  try {
    await navigator.clipboard.writeText(linkCliente(token.value))
    avisar('Link copiado.')
  } catch {
    avisar('No se pudo copiar. Mantén presionado el link para copiarlo.', 'warning')
  }
}
async function regenerar() {
  if (!confirm('El link anterior dejará de servir. ¿Generar uno nuevo?')) return
  try {
    await regenerarLink()
    avisar('Link nuevo listo. Cópialo y compárteselo al cliente.')
  } catch (e) {
    avisar(mensajeError(e), 'error')
  }
}

// ---- Archivar ----
async function archivarCliente() {
  const texto = saldo.value > 0
    ? `Debe ${pesos(saldo.value)}. Se archiva y deja de aparecer en tu lista, pero su deuda se guarda. ¿Archivar?`
    : '¿Archivar a este cliente? Dejará de aparecer en tu lista.'
  if (!confirm(texto)) return
  try {
    await archivar()
    router.push({ name: 'deudores' })
  } catch (e) {
    avisar(mensajeError(e), 'error')
  }
}

const etiquetaTipo: Record<string, string> = { fiado: 'Fiado', abono: 'Abono con CoDi', ajuste: 'Ajuste' }

// ---- Datos para las tarjetas ----
const uso = computed(() => {
  const l = fila.value?.limite_centavos || 0
  return l > 0 ? Math.min(100, Math.max(0, (saldo.value / l) * 100)) : 0
})
const sumar = (tipo: TipoMovimiento) => movimientos.value.filter((m) => m.tipo === tipo).reduce((t, m) => t + m.monto_centavos, 0)
const totalFiado = computed(() => sumar('fiado'))
const totalAbonado = computed(() => sumar('abono'))
const ultimoAbono = computed(() => movimientos.value.find((m) => m.tipo === 'abono') || null)
const iniciales = computed(() =>
  String(cliente.value?.nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase(),
)
</script>

<template>
  <div class="flex flex-col gap-5 py-8">
    <RouterLink :to="{ name: 'deudores' }" class="text-sm font-semibold opacity-70 hover:opacity-100">← Inicio</RouterLink>

    <Cargando v-if="cargando" />
    <Aviso v-else-if="error" :texto="error" :reintentar="cargar" />

    <template v-else-if="cliente">
      <Aviso v-if="archivado" tipo="warning" texto="Este cliente está archivado." />
      <Aviso :tipo="mensajeTipo" :texto="mensaje" />
      <VerificarTelefono
        v-if="verificando && !cliente.telefono_verificado_at"
        :cliente-id="cliente.id" :telefono="cliente.telefono" class="bg-base-100" @verificado="telefonoConfirmado"
      />

      <div class="bento">
        <!-- 1. Saldo (grande) -->
        <section class="t-saldo rounded-box bg-portada p-7 text-portada-texto md:p-8">
          <div class="flex items-start gap-4">
            <span class="avatar-ini" :class="{ 'avatar-vencido': fila?.vencido }" aria-hidden="true">{{ iniciales }}</span>
            <div class="min-w-0 flex-1">
              <h1 class="titulo-cartel break-words text-4xl md:text-5xl">{{ cliente.nombre }}</h1>
              <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span class="opacity-75">{{ telefonoBonito(cliente.telefono) }}</span>
                <span v-if="cliente.telefono_verificado_at" class="badge badge-success badge-sm" :title="`Confirmado el ${fechaHora(cliente.telefono_verificado_at)}`">Verificado</span>
                <button v-else-if="!archivado" type="button" class="badge badge-warning badge-sm cursor-pointer" @click="verificando = !verificando">Sin verificar · confirmar</button>
                <span v-if="fila" class="rounded-full border-2 border-secondary px-2.5 py-0.5 text-xs font-bold uppercase tracking-widest text-secondary">{{ fila.nivel_nombre }}</span>
              </div>
            </div>
          </div>

          <template v-if="fila">
            <p class="etiqueta mt-6"><span class="cuadrito"></span>{{ saldo >= 0 ? 'Debe' : 'Saldo a favor' }}</p>
            <p class="titulo-cartel monto cifra-grande mt-2" :class="{ 'text-success': saldo < 0 }">{{ pesosAbs(saldo) }}</p>

            <div class="mt-4">
              <div class="uso"><span :style="{ width: uso + '%' }" :class="{ 'uso-alto': uso >= 85 }"></span></div>
              <p class="mt-2 text-sm opacity-80">Le quedan <b class="monto">{{ pesos(fila.disponible_centavos) }}</b> de {{ pesos(fila.limite_centavos) }}</p>
            </div>

            <div v-if="cobroPendiente" class="mt-4 flex items-center gap-3 rounded-box border-2 border-secondary px-4 py-2 text-sm">
              <span class="flex-1">Cobro en curso por <b class="monto">{{ pesos(cobroPendiente.monto_centavos) }}</b></span>
              <RouterLink :to="{ name: 'cobro', params: { id: cobroPendiente.id } }" class="font-bold underline underline-offset-2">Ver</RouterLink>
            </div>

            <button v-if="!archivado" class="btn btn-secondary btn-lg mt-6 w-full" :disabled="saldo < 1" @click="abrirCobrarGeneral(props.id)">
              Cobrar con CoDi
            </button>
          </template>
        </section>

        <!-- 2. Anotar fiado: abre la ventana general con este cliente -->
        <button
          v-if="!archivado && fila"
          type="button"
          class="t-fiar t-accion rounded-box p-7 text-left"
          @click="abrirFiar(props.id)"
        >
          <span class="accion-mas" aria-hidden="true">+</span>
          <span class="titulo-cartel mt-auto block text-4xl md:text-5xl">Anotar fiado</span>
          <span class="mt-3 block text-base opacity-85">Le quedan <b class="monto">{{ pesos(fila.disponible_centavos) }}</b> disponibles</span>
        </button>

        <!-- 3. Próximo pago -->
        <section v-if="fila" class="t-chica rounded-box bg-base-100 p-6">
          <p class="etiqueta">Próximo pago</p>
          <p class="titulo mt-3 text-3xl font-extrabold first-letter:uppercase">{{ fila.toca_hoy ? 'Hoy' : fechaCorta(fila.proxima_fecha_pago) }}</p>
          <p class="mt-1 text-sm opacity-65">Paga cada {{ ({ semanal: 'semana', quincenal: 'quincena', mensual: 'mes' } as Record<string, string>)[fila.frecuencia_pago ?? ''] || fila.frecuencia_pago }}</p>
        </section>

        <!-- 4. Atraso -->
        <section v-if="fila" class="t-chica rounded-box p-6" :class="fila.vencido ? 'bg-error text-error-content' : 'bg-base-100'">
          <p class="etiqueta">Atraso</p>
          <p class="titulo mt-3 text-3xl font-extrabold">
            {{ fila.vencido ? `${fila.dias_atraso} ${fila.dias_atraso === 1 ? 'día' : 'días'}` : 'Al corriente' }}
          </p>
          <p class="mt-1 text-sm opacity-75">{{ fila.vencido ? 'Tiene un periodo sin cubrir' : 'Sin periodos vencidos' }}</p>
        </section>

        <!-- 5. Movimientos (alta, con scroll propio) -->
        <section class="t-movs flex flex-col rounded-box bg-base-100 p-6">
          <div class="flex items-center justify-between gap-2">
            <p class="etiqueta"><span class="cuadrito"></span>Movimientos <span class="opacity-50">{{ movimientos.length }}</span></p>
            <button v-if="!archivado && fila" class="btn btn-ghost btn-xs" @click="abrirAjuste">Corregir con un ajuste</button>
          </div>
          <p v-if="!movimientos.length" class="mt-4 text-base-content/70">Todavía no hay movimientos.</p>
          <TransitionGroup tag="ul" name="lista" class="movs mt-3 flex-1 divide-y divide-base-300 overflow-y-auto pr-1">
            <li v-for="m in movimientos" :key="m.id" class="flex items-center gap-3 py-2.5">
              <span class="tipo-punto" :class="`tipo-${m.tipo}`" aria-hidden="true"></span>
              <div class="min-w-0 flex-1">
                <p class="text-lg font-semibold">{{ etiquetaTipo[m.tipo] || m.tipo }}</p>
                <p v-if="m.nota" class="truncate text-sm text-base-content/70">
                  {{ m.nota }}<span v-if="!m.nota_visible" class="ml-1 text-xs opacity-60">(privada)</span>
                </p>
                <p class="text-xs text-base-content/55">
                  {{ fechaHora(m.created_at) }}<span
                    v-if="recibos[m.id]" :class="{ 'font-semibold text-success': recibos[m.id].estado === 'entregado', 'font-semibold text-error': recibos[m.id].estado === 'fallido' }"
                    :title="recibos[m.id].error ?? `${recibos[m.id].canal === 'whatsapp' ? 'WhatsApp' : 'SMS'} al cliente con el monto y su saldo`"
                  > · {{ m.tipo === 'fiado' ? 'Aviso' : 'Recibo' }} {{ estadoMensaje[recibos[m.id].estado] }}</span>
                </p>
              </div>
              <div class="text-right">
                <p class="monto text-lg font-bold" :class="m.tipo === 'fiado' ? '' : 'text-success'">
                  {{ m.tipo === 'fiado' ? '+' : '−' }}{{ pesos(m.monto_centavos) }}
                </p>
                <button v-if="cancelable(m)" class="btn btn-ghost btn-xs text-error" @click="cancelar(m)">Cancelar</button>
              </div>
            </li>
          </TransitionGroup>
        </section>

        <!-- 6. Totales -->
        <section class="t-totales rounded-box bg-base-100 p-6">
          <div class="grid grid-cols-3 gap-4">
            <div>
              <p class="etiqueta">Fiado</p>
              <p class="titulo monto mt-2 text-2xl font-extrabold">{{ pesos(totalFiado) }}</p>
            </div>
            <div>
              <p class="etiqueta">Abonado</p>
              <p class="titulo monto mt-2 text-2xl font-extrabold text-success">{{ pesos(totalAbonado) }}</p>
            </div>
            <div>
              <p class="etiqueta">Último abono</p>
              <p class="titulo mt-2 text-2xl font-extrabold first-letter:uppercase">{{ ultimoAbono ? fechaCorta(ultimoAbono.created_at.slice(0, 10)) : '—' }}</p>
            </div>
          </div>
        </section>

        <!-- 7. Su link -->
        <section v-if="!archivado && token" class="t-media rounded-box bg-base-100 p-6">
          <p class="etiqueta"><span class="cuadrito"></span>Su {{ marca.tarjeta }}</p>
          <p class="mt-3 truncate text-sm text-base-content/70" :title="linkCliente(token)">{{ linkCliente(token) }}</p>
          <button class="btn btn-sm mt-3 w-full" @click="copiarLink">Copiar link</button>
          <p v-if="fila?.whatsapp_permitido === false" class="mt-2 text-xs opacity-70">El cliente pidió no recibir mensajes.</p>
          <button class="mt-2 text-xs font-semibold underline underline-offset-2 opacity-70 hover:opacity-100" @click="regenerar">Cambiar link (si se filtró)</button>
        </section>

        <!-- 8. Nivel -->
        <section v-if="!archivado && fila" class="t-media rounded-box bg-base-100 p-6">
          <p class="etiqueta"><span class="cuadrito"></span>Nivel de fiado</p>
          <div v-if="fila.sugerir_subir_nivel && nivelSiguiente" class="mt-3 flex items-center gap-2 rounded-box border-2 border-secondary px-3 py-2 text-sm">
            <span class="flex-1">Pagó a tiempo 3 periodos. ¿Subir a <b>{{ nivelSiguiente.nombre }}</b>?</span>
            <button class="btn btn-secondary btn-xs" :disabled="cambiandoNivel" @click="subirNivel">Subir</button>
          </div>
          <div class="mt-4 grid grid-cols-2 gap-2">
            <button
              v-for="n in niveles"
              :key="n.id"
              type="button"
              class="nivel-op"
              :class="{
                'nivel-actual': n.id === fila.nivel_id,
                'nivel-elegido': n.id === nivelElegido,
                'nivel-corto': n.limite_centavos < saldo,
              }"
              :disabled="n.id === fila.nivel_id || cambiandoNivel"
              :aria-pressed="n.id === nivelElegido"
              @click="nivelElegido = nivelElegido === n.id ? '' : n.id"
            >
              <span class="block font-bold">{{ n.nombre }}</span>
              <span class="monto block text-xs opacity-75">hasta {{ pesos(n.limite_centavos) }}</span>
              <span v-if="n.id === fila.nivel_id" class="nivel-tag">Actual</span>
            </button>
          </div>
          <p v-if="nivelElegido && (niveles.find((x) => x.id === nivelElegido)?.limite_centavos || 0) < saldo" class="mt-2 text-xs opacity-75">
            Su saldo pasa ese límite: se respeta lo que debe, pero no podrá fiar más hasta que abone.
          </p>
          <button
            v-if="nivelElegido"
            class="btn btn-primary btn-sm mt-3 w-full"
            :disabled="cambiandoNivel"
            @click="guardarNivel"
          >
            <span v-if="cambiandoNivel" class="loading loading-spinner loading-xs"></span>
            Cambiar a {{ niveles.find((x) => x.id === nivelElegido)?.nombre }}
          </button>
          <button class="mt-3 text-xs font-semibold text-error underline underline-offset-2" @click="archivarCliente">Archivar cliente</button>
        </section>
      </div>
    </template>

    <!-- Diálogo: cobrar -->
    <dialog ref="dlgCobrar" class="modal modal-bottom sm:modal-middle">
      <form class="modal-box flex flex-col gap-3" @submit.prevent="enviarCobro">
        <h3 class="text-lg font-bold">Cobrar con CoDi</h3>
        <CampoMonto v-model="cobroMonto" etiqueta="¿Cuánto va a abonar?" :ayuda="`Debe ${pesos(saldo)}. Mínimo $0.01.`" />
        <Aviso :texto="cobroError" />
        <div class="modal-action mt-0">
          <button type="button" class="btn" @click="dlgCobrar?.close()">Cerrar</button>
          <button type="submit" class="btn btn-secondary" :disabled="cobrando">
            <span v-if="cobrando" class="loading loading-spinner"></span>
            Generar QR
          </button>
        </div>
      </form>
      <form method="dialog" class="modal-backdrop"><button>cerrar</button></form>
    </dialog>

    <!-- Diálogo: ajuste -->
    <dialog ref="dlgAjuste" class="modal modal-bottom sm:modal-middle">
      <form class="modal-box flex flex-col gap-3" @submit.prevent="enviarAjuste">
        <h3 class="text-lg font-bold">Ajuste</h3>
        <p class="text-sm text-base-content/70">
          Resta del saldo para corregir un fiado mal anotado. No es un pago: los pagos solo entran por CoDi.
        </p>
        <CampoMonto v-model="ajusteMonto" etiqueta="¿Cuánto restar?" />
        <CampoMarca v-model="ajusteNota" etiqueta="¿Por qué?" maxlength="140" placeholder="Obligatorio" />
        <label class="label cursor-pointer justify-start gap-2">
          <input v-model="ajusteVisible" type="checkbox" class="checkbox checkbox-sm checkbox-secondary" />
          <span>Mostrarle la nota al cliente</span>
        </label>
        <Aviso :texto="ajusteError" />
        <div class="modal-action mt-0">
          <button type="button" class="btn" @click="dlgAjuste?.close()">Cerrar</button>
          <button type="submit" class="btn btn-primary" :disabled="ajustando">
            <span v-if="ajustando" class="loading loading-spinner"></span>
            Registrar ajuste
          </button>
        </div>
      </form>
      <form method="dialog" class="modal-backdrop"><button>cerrar</button></form>
    </dialog>
  </div>
</template>

<style scoped>
/* Bento: 12 columnas en escritorio, una columna en celular */
.bento {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: minmax(0, 1fr);
}
@media (min-width: 768px) {
  .bento {
    grid-template-columns: repeat(12, minmax(0, 1fr));
    grid-auto-rows: minmax(0, auto);
  }
  .t-saldo { grid-column: span 5; grid-row: span 2; display: flex; flex-direction: column; }
  .t-saldo button { margin-top: auto; }
  .t-fiar { grid-column: span 4; grid-row: span 2; }
  .t-saldo, .t-fiar { min-height: 26rem; }
  .t-chica { grid-column: span 3; }
  .t-movs { grid-column: span 7; grid-row: span 3; max-height: 40rem; }
  .t-totales { grid-column: span 5; }
  .t-media { grid-column: span 5; }
}
@media (max-width: 767px) {
  .movs { max-height: 24rem; }
}

.etiqueta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  opacity: 0.85;
}
.cuadrito {
  width: 0.55rem;
  height: 0.55rem;
  background: var(--marca-secundario);
}

.avatar-ini {
  display: grid;
  place-items: center;
  width: 3.75rem;
  height: 3.75rem;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--marca-portada-texto);
  color: var(--marca-portada);
  font-family: var(--marca-fuente-titulo);
  font-weight: 800;
}
.avatar-vencido {
  background: var(--marca-error);
  color: var(--marca-error-texto);
}

.uso {
  height: 6px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--marca-portada-texto) 20%, transparent);
  overflow: hidden;
}
.uso span {
  display: block;
  height: 100%;
  background: var(--marca-secundario);
}
.uso .uso-alto { background: var(--marca-error); }

.tipo-punto {
  width: 0.6rem;
  height: 0.6rem;
  flex-shrink: 0;
  border-radius: 999px;
}
.tipo-fiado { background: var(--marca-primario); }
.tipo-abono { background: var(--marca-exito); }
.tipo-ajuste { background: var(--marca-secundario); }

/* Niveles como opciones visibles */
.nivel-op {
  position: relative;
  border: 2px solid var(--marca-borde);
  border-radius: 1rem;
  padding: 0.6rem 0.8rem;
  text-align: left;
  background: var(--marca-tarjeta);
  transition: border-color 0.15s;
}
.nivel-op:not(:disabled):hover { border-color: var(--marca-secundario); }
.nivel-actual {
  background: var(--marca-portada);
  border-color: var(--marca-portada);
  color: var(--marca-portada-texto);
  cursor: default;
}
.nivel-elegido { border-color: var(--marca-secundario); background: color-mix(in oklab, var(--marca-secundario) 14%, var(--marca-tarjeta)); }
.nivel-tag {
  position: absolute;
  top: 0.45rem;
  right: 0.55rem;
  font-size: 0.6rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--marca-secundario);
}

/* Bloque de acción: anotar fiado */
.t-accion {
  display: flex;
  flex-direction: column;
  background: var(--marca-secundario);
  color: var(--marca-secundario-texto);
  transition: transform 0.15s;
}
.t-accion:hover { transform: translateY(-2px); }
.accion-mas {
  display: grid;
  place-items: center;
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 999px;
  border: 3px solid currentColor;
  font-size: 2rem;
  font-weight: 800;
  line-height: 1;
}
</style>
