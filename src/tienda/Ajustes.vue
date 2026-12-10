<script setup lang="ts">
import { marca } from '../config/marca'
import { ref, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useSesion } from '../stores/sesion'
import { useNiveles } from '../composables/useNiveles'
import { supabase } from '../lib/supabase'
import { simularDiaDePago, resetDemo, traducirError, ErrorApp, enviarRecordatorios, consulta, type ResumenRecordatorios } from '../lib/api'
import { pesos, aCentavos, aPesosInput } from '../lib/dinero'
import { aE164, telefonoBonito } from '../lib/telefono'
import { waRecordatorio } from '../lib/enlaces'
import { fechaHora } from '../lib/fechas'
import type { Tables } from '../types/database'
import type { Nivel, ResultadoDiaDePago, Ubicacion } from '../types/dominio'
import { origenDireccion } from '../stores/sesion'
import Aviso from '../componentes/Aviso.vue'
import CampoMarca from '../componentes/CampoMarca.vue'
import CampoDireccion from '../componentes/CampoDireccion.vue'
import CuentaCobro from '../componentes/CuentaCobro.vue'

const sesion = useSesion()
const router = useRouter()
async function salir() {
  await sesion.salir()
  router.push({ name: 'inicio' })
}

// ---- Niveles ----
const { niveles, error: errorNiveles, cargar: cargarNiveles, guardar, agregar, borrar } = useNiveles()
const edicion = ref<Record<string, { nombre: string; limite: string }>>({}) // id -> { nombre, limite }
const msgNiveles = ref('')
type TipoAviso = 'success' | 'error' | 'warning' | 'info'
const mensajeError = (e: unknown) => (e instanceof Error ? e.message : String(e))
const msgNivelesTipo = ref<TipoAviso>('success')

async function iniciarNiveles() {
  await cargarNiveles()
  edicion.value = Object.fromEntries(niveles.value.map((n) => [n.id, { nombre: n.nombre, limite: aPesosInput(n.limite_centavos) }]))
}
onMounted(iniciarNiveles)

function avisoNiveles(t: string, tipo: TipoAviso = 'success') {
  msgNiveles.value = t
  msgNivelesTipo.value = tipo
}

async function guardarNivel(n: Nivel) {
  const e = edicion.value[n.id]
  const limite = aCentavos(e.limite)
  if (!e.nombre.trim()) return avisoNiveles('El nivel necesita nombre.', 'error')
  if (!limite || limite <= 0) return avisoNiveles('Escribe un límite válido.', 'error')
  try {
    await guardar({ id: n.id, nombre: e.nombre.trim(), limite_centavos: limite })
    avisoNiveles(`“${e.nombre.trim()}” guardado.`)
  } catch (err) {
    avisoNiveles(mensajeError(err), 'error')
  }
}

const nuevoNombre = ref('')
const nuevoLimite = ref('')
async function agregarNivel() {
  const limite = aCentavos(nuevoLimite.value)
  if (!nuevoNombre.value.trim() || !limite) return avisoNiveles('Escribe nombre y límite del nivel nuevo.', 'error')
  try {
    // Las rutas de /tienda exigen sesión: la tienda ya está cargada.
    const f = await agregar(sesion.tienda!.id, nuevoNombre.value.trim(), limite)
    edicion.value[f.id] = { nombre: f.nombre, limite: aPesosInput(f.limite_centavos) }
    nuevoNombre.value = ''
    nuevoLimite.value = ''
    avisoNiveles('Nivel agregado.')
  } catch (err) {
    avisoNiveles(mensajeError(err), 'error')
  }
}

async function borrarNivel(n: Nivel) {
  if (!confirm(`¿Borrar el nivel “${n.nombre}”?`)) return
  try {
    await borrar(n.id)
    avisoNiveles('Nivel borrado.')
  } catch (err) {
    avisoNiveles(err instanceof ErrorApp && err.codigo === 'EN_USO' ? 'Ese nivel tiene clientes. Cámbialos de nivel antes de borrarlo.' : mensajeError(err), 'error')
  }
}

// ---- Recordatorios por WhatsApp o SMS ----
type Recordatorio = Tables<'recordatorios'> & { clientes: { nombre: string } | null }
const recordatorios = ref<Recordatorio[]>([])
const enviandoSms = ref(false)
const resumenSms = ref<ResumenRecordatorios | null>(null)
const errorSms = ref('')
const tipoSms: Record<string, string> = { previo: 'Paga mañana', dia: 'Le toca hoy', atraso: 'Atrasado' }
const estadoSms: Record<string, string> = { pendiente: 'En cola', enviado: 'Enviado', entregado: 'Entregado', fallido: 'Falló' }
// Cobro automático: el día de pago (y en atrasos) se le manda al cliente un cobro CoDi a su celular.
const cobroAuto = ref(sesion.tienda?.cobro_automatico ?? true)
const guardandoCobroAuto = ref(false)
async function cambiarCobroAuto() {
  errorSms.value = ''
  guardandoCobroAuto.value = true
  try {
    await sesion.actualizarTienda({ cobro_automatico: cobroAuto.value })
  } catch (e) {
    cobroAuto.value = !cobroAuto.value
    errorSms.value = mensajeError(e)
  } finally {
    guardandoCobroAuto.value = false
  }
}
async function cargarRecordatorios() {
  try {
    recordatorios.value = ((await consulta(
      supabase.from('recordatorios').select('*, clientes(nombre)').order('created_at', { ascending: false }).limit(8),
      'No se pudo cargar el historial de recordatorios.',
    )) || []) as Recordatorio[]
  } catch (e) {
    errorSms.value = mensajeError(e)
  }
}
onMounted(cargarRecordatorios)
async function mandarRecordatorios() {
  errorSms.value = ''
  resumenSms.value = null
  enviandoSms.value = true
  try {
    resumenSms.value = await enviarRecordatorios()
    await cargarRecordatorios()
    // Los estados (entregado / falló) llegan por webhook unos segundos después.
    setTimeout(cargarRecordatorios, 8000)
  } catch (e) {
    errorSms.value = mensajeError(e)
  } finally {
    enviandoSms.value = false
  }
}

// ---- Datos de la tienda ----
const tNombre = ref(sesion.tienda?.nombre || '')
const tTelefono = ref(sesion.tienda?.telefono ? telefonoBonito(sesion.tienda.telefono) : '')
const ubicacionDeTienda = (): Ubicacion => ({
  direccion: sesion.tienda?.direccion || '',
  lat: sesion.tienda?.lat ?? null,
  lng: sesion.tienda?.lng ?? null,
  place_id: sesion.tienda?.place_id ?? null,
})
const tUbicacion = ref<Ubicacion>(ubicacionDeTienda())
const tMostrarEnMapa = ref(!!sesion.tienda?.mostrar_en_mapa)
const msgTienda = ref('')
const msgTiendaTipo = ref<TipoAviso>('success')
async function guardarTienda() {
  msgTienda.value = ''
  if (!tNombre.value.trim()) {
    msgTiendaTipo.value = 'error'
    return (msgTienda.value = 'La tienda necesita nombre.')
  }
  let tel: string | null = null
  if (tTelefono.value.trim()) {
    tel = aE164(tTelefono.value)
    if (!tel) {
      msgTiendaTipo.value = 'error'
      return (msgTienda.value = 'El teléfono no parece válido.')
    }
  }
  try {
    const u = tUbicacion.value
    await sesion.actualizarTienda({
      nombre: tNombre.value.trim(),
      telefono: tel,
      direccion: u.direccion.trim() || null,
      lat: u.lat,
      lng: u.lng,
      place_id: u.place_id,
      origen: origenDireccion(u.place_id),
      mostrar_en_mapa: tMostrarEnMapa.value,
    })
    msgTiendaTipo.value = 'success'
    msgTienda.value = 'Datos guardados.'
  } catch (e) {
    msgTiendaTipo.value = 'error'
    msgTienda.value = mensajeError(e)
  }
}

// ---- Día de pago ----
const simulando = ref(false)
const resultadoDia = ref<ResultadoDiaDePago | null>(null)
const errorDia = ref('')
async function simularDia() {
  errorDia.value = ''
  simulando.value = true
  try {
    const r = await simularDiaDePago()
    // La simulación no trae el consentimiento: se consulta para no ofrecer WhatsApp a quien lo retiró.
    const ids = (r?.cobrar_hoy || []).map((c) => c.cliente_id)
    if (ids.length) {
      const { data } = await supabase.from('saldos_clientes').select('cliente_id, whatsapp_permitido').in('cliente_id', ids)
      const permiso = Object.fromEntries((data || []).map((f) => [f.cliente_id, f.whatsapp_permitido]))
      r.cobrar_hoy = r.cobrar_hoy.map((c) => ({ ...c, whatsapp_permitido: permiso[c.cliente_id] !== false }))
    }
    resultadoDia.value = r
  } catch (e) {
    errorDia.value = mensajeError(e)
  } finally {
    simulando.value = false
  }
}
const waDe = (c: ResultadoDiaDePago['cobrar_hoy'][number]) =>
  waRecordatorio({ tienda: sesion.tienda?.nombre, cliente: c.nombre, telefono: c.telefono, token: c.token_publico, saldo_centavos: c.saldo_centavos })

// ---- Demo ----
const reseteando = ref(false)
const msgDemo = ref('')
const msgDemoTipo = ref<TipoAviso>('success')
async function restablecer() {
  if (!confirm('Se borran los cambios y vuelven los clientes de ejemplo. ¿Seguir?')) return
  reseteando.value = true
  msgDemo.value = ''
  try {
    await resetDemo()
    await Promise.all([sesion.cargarTienda(), iniciarNiveles()])
    resultadoDia.value = null
    tNombre.value = sesion.tienda?.nombre || ''
    tTelefono.value = sesion.tienda?.telefono ? telefonoBonito(sesion.tienda.telefono) : ''
    tUbicacion.value = ubicacionDeTienda()
    tMostrarEnMapa.value = !!sesion.tienda?.mostrar_en_mapa
    msgDemoTipo.value = 'success'
    msgDemo.value = 'Demo restablecida.'
  } catch (e) {
    msgDemoTipo.value = 'error'
    msgDemo.value = mensajeError(e)
  } finally {
    reseteando.value = false
  }
}

// ---- Cuenta (no disponible en la demo) ----
const nuevaContrasena = ref('')
const msgCuenta = ref('')
const msgCuentaTipo = ref<TipoAviso>('success')
async function cambiarContrasena() {
  msgCuenta.value = ''
  if (nuevaContrasena.value.length < 6) {
    msgCuentaTipo.value = 'error'
    return (msgCuenta.value = 'Usa al menos 6 caracteres.')
  }
  const { error } = await supabase.auth.updateUser({ password: nuevaContrasena.value }).catch((e) => ({ error: e }))
  if (error) {
    msgCuentaTipo.value = 'error'
    msgCuenta.value = traducirError(error, 'No se pudo cambiar la contraseña.').message
  } else {
    msgCuentaTipo.value = 'success'
    msgCuenta.value = 'Contraseña cambiada.'
    nuevaContrasena.value = ''
  }
}

</script>

<template>
  <div class="flex flex-col gap-5 py-8">
    <h1 class="titulo-cartel text-4xl md:text-5xl">Ajustes</h1>

    <div class="bento">
      <!-- 1. Niveles (tabla compacta) -->
      <section class="t-niveles flex flex-col rounded-box bg-base-100 p-6">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <p class="etiqueta"><span class="cuadrito"></span>Niveles de fiado</p>
          <p class="text-sm opacity-65">Lo máximo que le fías a cada cliente según su nivel.</p>
        </div>
        <Aviso :texto="errorNiveles" :reintentar="iniciarNiveles" class="mt-3" />

        <div class="tabla mt-4" role="table" aria-label="Niveles de fiado">
          <div class="fila-tabla cabecera" role="row">
            <span role="columnheader">#</span>
            <span role="columnheader">Nombre</span>
            <span role="columnheader">Límite</span>
            <span role="columnheader" class="sr-only">Acciones</span>
          </div>
          <TransitionGroup tag="div" name="lista">
            <div v-for="(n, i) in niveles" :key="n.id" class="fila-tabla" role="row">
              <template v-if="edicion[n.id]">
                <span class="orden" role="cell">{{ i + 1 }}</span>
                <input v-model="edicion[n.id].nombre" class="celda" aria-label="Nombre del nivel" role="cell" />
                <label class="celda celda-monto" role="cell">
                  <span aria-hidden="true">$</span>
                  <input v-model="edicion[n.id].limite" inputmode="decimal" autocomplete="off" class="monto" aria-label="Límite en pesos" />
                </label>
                <span class="flex justify-end gap-1" role="cell">
                  <button class="btn btn-primary btn-xs" @click="guardarNivel(n)">Guardar</button>
                  <button class="btn btn-ghost btn-xs text-error" :aria-label="`Borrar ${n.nombre}`" @click="borrarNivel(n)">Borrar</button>
                </span>
              </template>
            </div>
          </TransitionGroup>
          <form class="fila-tabla fila-nueva" role="row" @submit.prevent="agregarNivel">
            <span class="orden" role="cell">+</span>
            <input v-model="nuevoNombre" class="celda" placeholder="Nivel nuevo" aria-label="Nombre del nivel nuevo" role="cell" />
            <label class="celda celda-monto" role="cell">
              <span aria-hidden="true">$</span>
              <input v-model="nuevoLimite" inputmode="decimal" autocomplete="off" class="monto" placeholder="0.00" aria-label="Límite del nivel nuevo" />
            </label>
            <span class="flex justify-end" role="cell">
              <button type="submit" class="btn btn-secondary btn-xs">Agregar</button>
            </span>
          </form>
        </div>
        <Aviso :tipo="msgNivelesTipo" :texto="msgNiveles" class="mt-3" />
      </section>

      <!-- 2. Día de pago -->
      <section class="t-dia flex flex-col rounded-box bg-portada p-6 text-portada-texto">
        <p class="etiqueta"><span class="cuadrito"></span>Día de pago</p>
        <p class="mt-2 text-sm opacity-80">
          Cada noche se revisa a quién le toca pagar. Para probarlo ahora, simula que hoy es el día de pago de todos los que deben.
        </p>
        <button class="btn btn-secondary mt-4" :disabled="simulando" @click="simularDia">
          <span v-if="simulando" class="loading loading-spinner"></span>
          Simular día de pago
        </button>
        <Aviso :texto="errorDia" :reintentar="simularDia" class="mt-3" />
        <div v-if="resultadoDia" class="mt-4 flex min-h-0 flex-1 flex-col">
          <p class="text-sm">
            Periodos cerrados <b>{{ resultadoDia.cerrados ?? 0 }}</b> · Vencidos <b>{{ resultadoDia.vencidos ?? 0 }}</b>
          </p>
          <p v-if="!resultadoDia.cobrar_hoy?.length" class="mt-2 text-sm opacity-75">Nadie tiene saldo pendiente hoy.</p>
          <TransitionGroup v-else tag="ul" name="lista" class="mt-2 min-h-0 flex-1 divide-y divide-portada-texto/15 overflow-y-auto pr-1">
            <li v-for="c in resultadoDia.cobrar_hoy" :key="c.cliente_id" class="flex items-center gap-3 py-2">
              <RouterLink :to="{ name: 'cliente', params: { id: c.cliente_id } }" class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ c.nombre }}</span>
                <span class="monto text-sm opacity-75">{{ pesos(c.saldo_centavos) }}</span>
              </RouterLink>
              <a v-if="c.whatsapp_permitido" :href="waDe(c)" target="_blank" rel="noopener" class="btn btn-success btn-xs">WhatsApp</a>
              <span v-else class="text-right text-xs font-semibold opacity-70">No recibe<br />mensajes</span>
            </li>
          </TransitionGroup>
        </div>
      </section>

      <CuentaCobro class="t-sms" />

      <!-- 5. Recordatorios por WhatsApp o SMS -->
      <section class="t-sms flex flex-col rounded-box border-2 border-secondary bg-base-100 p-6">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="etiqueta"><span class="cuadrito"></span>Recordatorios por WhatsApp</p>
            <p class="mt-2 max-w-xl text-sm opacity-75">
              Salen solos todos los días a las 10:00 por WhatsApp, o por SMS si WhatsApp falla: un día antes de la fecha de pago,
              el mismo día y cada 3 días si hay atraso. Solo a quien aceptó recibirlos; responden BAJA para dejar de recibirlos.
            </p>
            <label class="mt-3 flex min-h-11 max-w-xl cursor-pointer items-start gap-3">
              <input v-model="cobroAuto" type="checkbox" class="checkbox checkbox-secondary mt-0.5" :disabled="guardandoCobroAuto" @change="cambiarCobroAuto" />
              <span class="text-sm">
                <span class="block font-semibold">Cobro automático con CoDi</span>
                <span class="block opacity-75">
                  El día que le toca y en los atrasos, también le llega a su app del banco una solicitud de cobro CoDi
                  por lo que debía pagar. Solo la aprueba si quiere; el saldo baja solo cuando paga.
                </span>
              </span>
            </label>
          </div>
          <button class="btn btn-secondary" :disabled="enviandoSms" @click="mandarRecordatorios">
            <span v-if="enviandoSms" class="loading loading-spinner loading-sm"></span>
            Enviar los de hoy ahora
          </button>
        </div>
        <Aviso :texto="errorSms" class="mt-3" />
        <p v-if="resumenSms" class="mt-3 text-sm font-semibold">
          {{ resumenSms.enviados }} enviados<template v-if="resumenSms.cobros_enviados"> · {{ resumenSms.cobros_enviados }} cobros CoDi</template><template
            v-if="resumenSms.cobros_fallidos"> · {{ resumenSms.cobros_fallidos }} cobros fallaron</template><template v-if="resumenSms.fallidos"> · {{ resumenSms.fallidos }} fallaron</template><template
            v-if="resumenSms.omitidos_modo_prueba"> · {{ resumenSms.omitidos_modo_prueba }} omitidos (modo prueba)</template><template
            v-if="!resumenSms.candidatos"> · hoy no le toca a nadie</template>
        </p>
        <p v-if="!recordatorios.length" class="mt-4 text-sm opacity-60">Todavía no se ha enviado ningún recordatorio.</p>
        <TransitionGroup v-else tag="ul" name="lista" class="mt-4 grid gap-x-6 md:grid-cols-2">
          <li v-for="r in recordatorios" :key="r.id" class="flex items-center gap-3 border-b border-base-300 py-2 text-sm">
            <span class="min-w-0 flex-1">
              <span class="block truncate font-semibold">{{ r.clientes?.nombre ?? r.telefono }}</span>
              <span class="block text-xs opacity-60">{{ tipoSms[r.tipo] }} · {{ r.canal === 'whatsapp' ? 'WhatsApp' : 'SMS' }} · {{ pesos(r.saldo_centavos) }}<template
                v-if="r.cobro_id && r.monto_cobro_centavos"> · cobro CoDi {{ pesos(r.monto_cobro_centavos) }}</template> · {{ fechaHora(r.created_at) }}</span>
            </span>
            <span class="estado-sms" :class="`estado-${r.estado}`" :title="r.error ?? ''">{{ estadoSms[r.estado] }}</span>
          </li>
        </TransitionGroup>
      </section>

      <!-- 3. Datos de la tienda -->
      <form class="t-tienda rounded-box bg-base-100 p-6" @submit.prevent="guardarTienda">
        <p class="etiqueta"><span class="cuadrito"></span>Datos de la tienda</p>
        <div class="mt-4 grid gap-5 md:grid-cols-2">
          <CampoMarca v-model="tNombre" etiqueta="Nombre de la tienda" placeholder="Abarrotes La Esquina" class="md:col-span-2" />
          <CampoMarca v-model="tTelefono" etiqueta="Teléfono" opcional type="tel" inputmode="tel" autocomplete="tel" placeholder="55 1234 5678" />
          <CampoDireccion v-model="tUbicacion" etiqueta="Dirección" opcional class="md:col-span-2" />
          <label class="flex min-h-11 cursor-pointer items-center gap-3 md:col-span-2">
            <input v-model="tMostrarEnMapa" type="checkbox" class="checkbox checkbox-secondary" />
            <span class="font-semibold">Mostrar mi tienda en el mapa de {{ marca.nombre }}</span>
          </label>
          <p v-if="tMostrarEnMapa && tUbicacion.lat == null" class="text-sm opacity-70 md:col-span-2">
            Para aparecer en el mapa, elige tu dirección en las sugerencias o márcala en el mapa.
          </p>
        </div>
        <Aviso :tipo="msgTiendaTipo" :texto="msgTienda" class="mt-3" />
        <button type="submit" class="btn btn-primary mt-5">Guardar datos</button>
      </form>

      <!-- 4. Demo -->
      <section v-if="sesion.esDemo" class="t-chica flex flex-col rounded-box border-2 border-secondary p-6">
        <p class="etiqueta"><span class="cuadrito"></span>Tienda de demostración</p>
        <p class="mt-2 text-sm opacity-75">Se restablece sola cada hora. Hazlo ahora para empezar de cero.</p>
        <button class="btn btn-secondary btn-sm mt-auto" :disabled="reseteando" @click="restablecer">
          <span v-if="reseteando" class="loading loading-spinner loading-xs"></span>
          Restablecer demo
        </button>
        <Aviso :tipo="msgDemoTipo" :texto="msgDemo" class="mt-2" />
      </section>

      <!-- 6. Cuenta -->
      <section class="t-chica flex flex-col rounded-box bg-base-100 p-6">
        <p class="etiqueta"><span class="cuadrito"></span>Cuenta</p>
        <p class="mt-2 truncate text-sm opacity-75" :title="sesion.usuario?.email">{{ sesion.usuario?.email }}</p>
        <form v-if="!sesion.esDemo" class="mt-3 flex flex-wrap items-end gap-3" @submit.prevent="cambiarContrasena">
          <CampoMarca v-model="nuevaContrasena" etiqueta="Contraseña nueva" type="password" autocomplete="new-password" placeholder="Mínimo 6" class="w-full min-w-0" />
          <button type="submit" class="btn btn-sm">Cambiar</button>
        </form>
        <Aviso :tipo="msgCuentaTipo" :texto="msgCuenta" class="mt-2" />
        <!-- En celular no hay barra superior: aquí se cierra la sesión -->
        <button type="button" class="btn btn-sm btn-outline mt-4 lg:hidden" @click="salir">Cerrar sesión</button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.bento {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: minmax(0, 1fr);
}
@media (min-width: 768px) {
  .bento { grid-template-columns: repeat(12, minmax(0, 1fr)); }
  .t-niveles { grid-column: span 7; grid-row: span 2; }
  .t-dia { grid-column: span 5; grid-row: span 2; max-height: 32rem; }
  .t-tienda { grid-column: span 6; }
  .t-chica { grid-column: span 3; }
  .t-sms { grid-column: span 12; }
}
.estado-sms {
  flex-shrink: 0;
  border-radius: 999px;
  padding: 0.1rem 0.6rem;
  font-size: 0.72rem;
  font-weight: 800;
  border: 2px solid var(--marca-borde);
}
.estado-entregado { border-color: var(--color-success); color: var(--color-success); }
.estado-fallido { border-color: var(--color-error); color: var(--color-error); }

.etiqueta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.15em;
  text-transform: uppercase;
}
.cuadrito { width: 0.6rem; height: 0.6rem; background: var(--marca-secundario); }

/* Tabla compacta de niveles */
.fila-tabla {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) 8.5rem auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0;
  border-bottom: 1px solid var(--marca-borde);
}
@media (max-width: 639px) {
  .fila-tabla { grid-template-columns: 1.75rem minmax(0, 1fr) 6.5rem; row-gap: 0.25rem; }
  .fila-tabla > :nth-child(4) { grid-column: 2 / -1; }
  .cabecera > :nth-child(4) { display: none; }
}
.cabecera {
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.6;
  padding-top: 0;
}
.fila-nueva { border-bottom: 0; }
.orden {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 999px;
  background: var(--marca-portada);
  color: var(--marca-portada-texto);
  font-size: 0.8rem;
  font-weight: 800;
}
.fila-nueva .orden { background: var(--marca-secundario); color: var(--marca-secundario-texto); }
.celda {
  min-width: 0;
  width: 100%;
  background: transparent;
  border: 0;
  border-bottom: 2px solid transparent;
  padding: 0.25rem 0;
  font-family: var(--marca-fuente-titulo);
  font-size: 1.05rem;
  font-weight: 700;
  color: inherit;
  outline: none;
  transition: border-color 0.15s;
}
.celda:hover { border-bottom-color: var(--marca-borde); }
.celda:focus, .celda:focus-within { border-bottom-color: var(--marca-secundario); }
.celda::placeholder, .celda input::placeholder { color: currentColor; opacity: 0.35; font-weight: 500; }
.celda-monto { display: flex; align-items: center; gap: 0.25rem; }
.celda-monto span { opacity: 0.45; }
.celda-monto input {
  min-width: 0;
  width: 100%;
  background: transparent;
  border: 0;
  outline: none;
  font: inherit;
  color: inherit;
}
</style>
