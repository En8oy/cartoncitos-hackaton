// Envoltura de las Edge Functions y RPC de docs/contratos.md.
// Todas las funciones devuelven los datos o lanzan un ErrorApp con un
// mensaje en español listo para la pantalla (err.message) y err.codigo.
import { supabase } from './supabase'
import type { Database } from '../types/database'
import type {
  CanalCobro,
  CartoncitoPublico,
  Consentimiento,
  FichaDirectorio,
  Frecuencia,
  PuntoMapa,
  Rectangulo,
  RespuestaCobro,
  ResumenMapa,
  ResultadoDiaDePago,
} from '../types/dominio'

export class ErrorApp extends Error {
  codigo?: string
  /** Estado HTTP cuando el error viene de una Edge Function. */
  declare status?: number
  /** Datos extra que manda el servidor (p. ej. disponible_centavos del trigger de límite). */
  [extra: string]: unknown

  constructor(mensaje: string, codigo = 'ERROR', extra: Record<string, unknown> = {}) {
    super(mensaje)
    this.name = 'ErrorApp'
    this.codigo = codigo
    Object.assign(this, extra)
  }
}

const SIN_CONEXION = 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.'

const MENSAJES_CODIGO: Record<string, string> = {
  PEY_NO_RESPONDE: 'No se pudo generar el cobro, intenta de nuevo.',
  PEY_PENDIENTE: 'Los cobros con CoDi todavía no están activos.',
  NO_AUTORIZADO: 'Tu sesión expiró. Vuelve a entrar.',
  NO_ENCONTRADO: 'No encontramos lo que buscas.',
}

const MENSAJES_AUTH: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  user_already_exists: 'Ya existe una cuenta con ese correo. Mejor inicia sesión.',
  email_exists: 'Ya existe una cuenta con ese correo. Mejor inicia sesión.',
  weak_password: 'La contraseña es muy corta. Usa al menos 6 caracteres.',
  email_address_invalid: 'Ese correo no parece válido.',
  validation_failed: 'Revisa el correo y la contraseña.',
  over_request_rate_limit: 'Demasiados intentos. Espera un momento.',
  email_not_confirmed: 'Tu correo no está confirmado.',
  same_password: 'La contraseña nueva debe ser distinta.',
}

/** Campos que pueden traer los errores de PostgREST, Auth y Functions. */
interface ErrorCrudo {
  message?: string
  name?: string
  code?: string
  details?: string
  __isAuthError?: boolean
}

// `err` puede ser cualquier cosa (incluso un string); leer propiedades de un
// primitivo da undefined, igual que en la versión JS.
function esErrorDeRed(entrada: unknown): boolean {
  const err = entrada as ErrorCrudo | null | undefined
  const m = String(err?.message || err || '')
  return (
    err?.name === 'FunctionsFetchError' ||
    err?.name === 'AuthRetryableFetchError' ||
    /Failed to fetch|NetworkError|Load failed|fetch failed|ERR_CONNECTION/i.test(m)
  )
}

// Convierte cualquier error (PostgREST, Auth, Functions, red) a ErrorApp.
export function traducirError(entrada: unknown, porDefecto = 'Algo salió mal, intenta de nuevo.'): ErrorApp {
  if (!entrada) return new ErrorApp(porDefecto)
  if (entrada instanceof ErrorApp) return entrada
  if (esErrorDeRed(entrada)) return new ErrorApp(SIN_CONEXION, 'SIN_CONEXION')
  const err = entrada as ErrorCrudo

  // Trigger de límite y otros raise exception: el mensaje ya viene en español.
  if (err.code === 'P0001') {
    let extra: { codigo?: string; [clave: string]: unknown } = {}
    try {
      extra = JSON.parse(err.details || '{}')
    } catch { /* detail no es JSON */ }
    return new ErrorApp(err.message as string, extra.codigo || 'P0001', extra)
  }
  if (err.code === '23505') return new ErrorApp('Ya existe un registro igual (¿teléfono repetido?).', 'DUPLICADO')
  if (err.code === '23503') return new ErrorApp('No se puede borrar porque tiene clientes asignados.', 'EN_USO')
  if (err.code === '23514') return new ErrorApp('Revisa los datos: hay un valor no permitido.', 'ENTRADA_INVALIDA')
  if (err.code === '42501') return new ErrorApp('No tienes permiso para hacer esto.', 'NO_AUTORIZADO')
  if (err.code === 'PGRST116') return new ErrorApp('No encontramos lo que buscas.', 'NO_ENCONTRADO')

  // Supabase Auth
  if (err.name?.startsWith('Auth') || err.__isAuthError) {
    return new ErrorApp((err.code && MENSAJES_AUTH[err.code]) || porDefecto, err.code || 'AUTH')
  }
  return new ErrorApp(porDefecto)
}

// Revisa la respuesta { data, error } de supabase-js.
/** Cualquier respuesta `{ data, error }` de supabase-js. */
export interface RespuestaSupabase {
  data: unknown
  error: unknown
}

/** Tipo de `data` en la rama sin error de una respuesta de supabase-js. */
export type DatosDe<R> = R extends { error: null; data: infer D } ? D : never

export function revisar<R extends RespuestaSupabase>({ data, error }: R, porDefecto?: string): DatosDe<R> {
  if (error) throw traducirError(error, porDefecto)
  // Sin error, `data` es la de la rama de éxito (TS no estrecha la unión genérica).
  return data as DatosDe<R>
}

/** Cuerpo de error de las Edge Functions (contratos §3). */
interface CuerpoError {
  error?: string
  codigo?: string
}

async function invocar<T>(nombre: string, body: Record<string, unknown>, porDefecto: string): Promise<T> {
  let res
  try {
    res = await supabase.functions.invoke<T>(nombre, { body })
  } catch (e) {
    throw traducirError(e, porDefecto)
  }
  const { data, error } = res
  // functions-js tipa `error` como any, así que `!error` no estrecha la unión: sin error, data es T.
  if (!error) return data as T

  // Error HTTP de la función: el cuerpo trae { error, codigo }.
  if (error.name === 'FunctionsHttpError' && error.context) {
    // `error` es `any` en functions-js; `context` es el Response de fetch.
    let cuerpo: CuerpoError | null = null
    try {
      cuerpo = await error.context.json()
    } catch { /* sin cuerpo JSON */ }
    const codigo = cuerpo?.codigo || `HTTP_${error.context.status}`
    const mensaje = cuerpo?.error || MENSAJES_CODIGO[codigo] || porDefecto
    throw new ErrorApp(mensaje, codigo, { status: error.context.status })
  }
  throw traducirError(error, porDefecto)
}

// ---- Edge Functions ----

/** Entrada de crear-cobro: `cliente_id` (tendero) o `token` (cliente). */
export type EntradaCobro = {
  cliente_id?: string
  token?: string
  monto_centavos: number
  canal?: CanalCobro
}

export type AccionConsentimiento = 'confirmar' | 'retirar' | 'reactivar'

export interface RespuestaConsentimiento {
  consentimiento: Consentimiento
}

export interface RespuestaPreferencias {
  frecuencia_pago: Frecuencia
  proxima_fecha_pago: string
}

// { cliente_id, monto_centavos } (tendero) o { token, monto_centavos } (cliente)
// -> { cobro, puede_simular }
export const crearCobro = (entrada: EntradaCobro): Promise<RespuestaCobro> =>
  invocar('crear-cobro', entrada, 'No se pudo generar el cobro, intenta de nuevo.')

export const cancelarCobro = (cobro_id: string): Promise<RespuestaCobro> =>
  invocar('cancelar-cobro', { cobro_id }, 'No se pudo cancelar el cobro, intenta de nuevo.')

export const simularPago = (cobro_id: string, token?: string): Promise<{ ok: boolean }> =>
  invocar('simular-pago', token ? { cobro_id, token } : { cobro_id }, 'No se pudo simular el pago, intenta de nuevo.')

export const consultarCobro = (cobro_id: string, token?: string): Promise<RespuestaCobro> =>
  invocar('consultar-cobro', token ? { cobro_id, token } : { cobro_id }, 'No se pudo revisar el cobro.')

// Página pública del cliente (nombre de función fijado en el contrato).
export const obtenerCartoncito = (token: string): Promise<CartoncitoPublico> =>
  invocar('cartoncito', { token }, 'No se pudo cargar la información, intenta de nuevo.')

// Consentimiento del cliente desde su link: 'confirmar' | 'retirar' | 'reactivar'
export const guardarConsentimiento = (token: string, accion: AccionConsentimiento): Promise<RespuestaConsentimiento> =>
  invocar('consentimiento-cliente', { token, accion }, 'No se pudo guardar tu respuesta, intenta de nuevo.')

// Google Wallet
export const walletDisponible = (token: string): Promise<{ disponible: boolean }> =>
  invocar('wallet-pase', { token, solo_estado: true }, 'No se pudo revisar Google Wallet.')
export const walletLink = (token: string): Promise<{ link: string }> =>
  invocar('wallet-pase', { token }, 'No se pudo preparar tu pase de Google Wallet, intenta de nuevo.')
// Refresca el pase tras un cambio del tendero. Nunca rompe la acción principal.
export function walletActualizar(cliente_id: string): void {
  supabase.functions.invoke('wallet-actualizar', { body: { cliente_id } }).catch(() => {})
}

// Le avisa al cliente del fiado recién anotado. Nunca rompe la acción principal.
export function avisarFiado(movimiento_id: string): void {
  supabase.functions.invoke('avisar-fiado', { body: { movimiento_id } }).catch(() => {})
}

export const guardarPreferencias = (token: string, frecuencia_pago: Frecuencia): Promise<RespuestaPreferencias> =>
  invocar('preferencias-cliente', { token, frecuencia_pago }, 'No se pudo guardar, intenta de nuevo.')

// ---- RPC ----

type FuncionesRpc = Database['public']['Functions']

async function rpc<N extends keyof FuncionesRpc & string>(
  nombre: N,
  params: FuncionesRpc[N]['Args'],
  porDefecto: string,
): Promise<FuncionesRpc[N]['Returns']> {
  let res
  try {
    res = await supabase.rpc(nombre, params)
  } catch (e) {
    throw traducirError(e, porDefecto)
  }
  return revisar(res, porDefecto)
}

export const regenerarToken = (cliente_id: string): Promise<string> =>
  rpc('regenerar_token', { p_cliente_id: cliente_id }, 'No se pudo cambiar el link.')

// La RPC devuelve jsonb (`Json` en los tipos generados) con la forma de ResultadoDiaDePago.
export const simularDiaDePago = (): Promise<ResultadoDiaDePago> =>
  rpc('simular_dia_de_pago', {}, 'No se pudo simular el día de pago.') as Promise<unknown> as Promise<ResultadoDiaDePago>

export const resetDemo = (): Promise<void> => rpc('reset_demo', {}, 'No se pudo restablecer la demo.')

// RPC del mapa (contratos §10). Se llaman sin los tipos generados porque
// database.ts todavía no las trae; la forma de la respuesta está en dominio.ts.
type RpcSinTipos = { rpc: (nombre: string, params?: Record<string, unknown>) => PromiseLike<RespuestaSupabase> }

async function rpcMapa<T>(nombre: string, params: Record<string, unknown>, porDefecto: string): Promise<T> {
  let res: RespuestaSupabase
  try {
    res = await (supabase as unknown as RpcSinTipos).rpc(nombre, params)
  } catch (e) {
    throw traducirError(e, porDefecto)
  }
  return revisar(res, porDefecto) as T
}

export const mapaResumen = (): Promise<ResumenMapa> =>
  rpcMapa('mapa_resumen', {}, 'No se pudieron cargar los contadores del mapa.')

export const LIMITE_PUNTOS = 800

export async function mapaPuntos(r: Rectangulo, limite = LIMITE_PUNTOS): Promise<PuntoMapa[]> {
  const filas = await rpcMapa<PuntoMapa[] | null>(
    'mapa_puntos',
    { p_min_lat: r.min_lat, p_min_lng: r.min_lng, p_max_lat: r.max_lat, p_max_lng: r.max_lng, p_limite: limite },
    'No se pudieron cargar las tiendas del mapa.',
  )
  return filas || []
}

export const directorioFicha = (id: string): Promise<FichaDirectorio | null> =>
  rpcMapa('directorio_ficha', { p_id: id }, 'No se pudo cargar la tienda del directorio.')

export const vincularDirectorio = (id: string): Promise<void> =>
  rpcMapa('vincular_directorio', { p_id: id }, 'No se pudo ligar tu tienda con el directorio.')

/** De los place_id encontrados en vivo, cuáles ya reclamó una tienda de Cartoncito. */
export async function googleReclamadas(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const filas = await rpcMapa<Array<string | { google_reclamadas: string }> | null>(
    'google_reclamadas',
    { p_ids: ids.slice(0, 200) },
    'No se pudo revisar qué tiendas ya están registradas.',
  )
  return new Set((filas || []).map((f) => (typeof f === 'string' ? f : f.google_reclamadas)))
}

export const reclamarGoogle = (placeId: string, region: string): Promise<void> =>
  rpcMapa('reclamar_google', { p_place_id: placeId, p_region: region }, 'No se pudo reclamar tu tienda de Google Maps.')

// Consulta a tablas/vistas con traducción de errores.
export async function consulta<R extends RespuestaSupabase>(
  promesa: PromiseLike<R> | R,
  porDefecto = 'No se pudo cargar la información.',
): Promise<DatosDe<R>> {
  let res: R
  try {
    res = await promesa
  } catch (e) {
    throw traducirError(e, porDefecto)
  }
  return revisar(res, porDefecto)
}

/** Resultado de enviar-recordatorios. */
export interface ResumenRecordatorios {
  candidatos: number
  enviados: number
  fallidos: number
  omitidos_modo_prueba: number
  /** Cobros CoDi automáticos enviados al celular (día de pago y atrasos). */
  cobros_enviados?: number
  cobros_fallidos?: number
}

/** Manda por WhatsApp o SMS los recordatorios de hoy de la tienda con sesión (y los cobros CoDi automáticos). */
export function enviarRecordatorios(): Promise<ResumenRecordatorios> {
  return invocar<ResumenRecordatorios>('enviar-recordatorios', {}, 'No se pudieron enviar los recordatorios.')
}

/** Respuesta de verificar-telefono. */
export interface RespuestaVerificacion {
  enviado?: boolean
  expira_at?: string
  /** Por dónde salió el código. */
  canal?: 'whatsapp' | 'sms'
  verificado?: boolean
  telefono_verificado_at?: string
  /** Al confirmar: si salió el mensaje con el link de su cartoncito. */
  cartoncito?: boolean
}

/** Manda al cliente el mensaje de bienvenida (WhatsApp o SMS) con el código para confirmar su teléfono. */
export function enviarCodigoTelefono(cliente_id: string): Promise<RespuestaVerificacion> {
  return invocar<RespuestaVerificacion>('verificar-telefono', { cliente_id, accion: 'enviar' }, 'No se pudo mandar el código.')
}

/** Confirma el código que el cliente le dictó al tendero. */
export function confirmarCodigoTelefono(cliente_id: string, codigo: string): Promise<RespuestaVerificacion> {
  return invocar<RespuestaVerificacion>('verificar-telefono', { cliente_id, accion: 'confirmar', codigo }, 'No se pudo confirmar el código.')
}

/** Una cuenta de la tienda. La CLABE completa nunca regresa del servidor. */
export interface CuentaDeCobro {
  titular: string
  banco: string | null
  ultimos4: string
  estado: 'pendiente' | 'procesando' | 'activa' | 'error'
  error: string | null
  created_at: string
}
/** Respuesta de cuenta-cobro. Sin `activa`, los cobros llegan a la cuenta de pruebas. */
export interface EstadoCuentaCobro {
  es_demo: boolean
  activa: CuentaDeCobro | null
  en_tramite: CuentaDeCobro | null
  con_error: CuentaDeCobro | null
}
export interface NuevaCuenta {
  clabe: string
  titular: string
  entidad: 'PERSON' | 'BUSINESS'
  rfc?: string
}
/** Ver o registrar la cuenta donde la tienda recibe sus cobros CoDi. */
export const cuentaCobro = (entrada: { accion: 'ver' } | ({ accion: 'registrar' } & NuevaCuenta)): Promise<EstadoCuentaCobro> =>
  invocar('cuenta-cobro', { ...entrada }, entrada.accion === 'ver' ? 'No se pudo revisar tu cuenta.' : 'No se pudo registrar la cuenta, intenta de nuevo.')
