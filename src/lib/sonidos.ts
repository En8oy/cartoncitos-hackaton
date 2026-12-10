// Sonidos sintetizados con Web Audio (sin archivos). Los navegadores solo permiten
// audio después de que la persona toca la página: desbloquearAudio() se engancha al
// primer toque para que el sonido del pago suene aunque llegue solo por el webhook.

// Safari antiguo solo expone el constructor con prefijo.
declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext
  }
}

let ctx: AudioContext | null = null

function contexto(): AudioContext | null {
  if (ctx) return ctx
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  ctx = new AC()
  return ctx
}

export function desbloquearAudio(): void {
  const activar = () => {
    const c = contexto()
    if (c && c.state === 'suspended') c.resume()
  }
  window.addEventListener('pointerdown', activar, { once: true, capture: true })
  window.addEventListener('keydown', activar, { once: true, capture: true })
}

const reducido = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Una nota con envolvente rápida (ataque corto y caída exponencial).
interface OpcionesNota {
  frecuencia: number
  inicio?: number
  duracion?: number
  volumen?: number
  tipo?: OscillatorType
}

function nota(c: AudioContext, { frecuencia, inicio = 0, duracion = 0.25, volumen = 0.2, tipo = 'sine' }: OpcionesNota): void {
  const t = c.currentTime + inicio
  const osc = c.createOscillator()
  const gan = c.createGain()
  osc.type = tipo
  osc.frequency.setValueAtTime(frecuencia, t)
  gan.gain.setValueAtTime(0.0001, t)
  gan.gain.exponentialRampToValueAtTime(volumen, t + 0.01)
  gan.gain.exponentialRampToValueAtTime(0.0001, t + duracion)
  osc.connect(gan).connect(c.destination)
  osc.start(t)
  osc.stop(t + duracion + 0.05)
}

// Golpe metálico breve (ruido filtrado) para el "cha" de la caja registradora.
interface OpcionesGolpe {
  inicio?: number
  duracion?: number
  volumen?: number
}

function golpe(c: AudioContext, { inicio = 0, duracion = 0.08, volumen = 0.15 }: OpcionesGolpe): void {
  const t = c.currentTime + inicio
  const largo = Math.floor(c.sampleRate * duracion)
  const buffer = c.createBuffer(1, largo, c.sampleRate)
  const datos = buffer.getChannelData(0)
  for (let i = 0; i < largo; i++) datos[i] = (Math.random() * 2 - 1) * (1 - i / largo)
  const fuente = c.createBufferSource()
  fuente.buffer = buffer
  const filtro = c.createBiquadFilter()
  filtro.type = 'highpass'
  filtro.frequency.value = 3000
  const gan = c.createGain()
  gan.gain.setValueAtTime(volumen, t)
  fuente.connect(filtro).connect(gan).connect(c.destination)
  fuente.start(t)
}

function tocar(fn: (c: AudioContext) => void): void {
  if (reducido()) return
  try {
    const c = contexto()
    if (!c) return
    if (c.state === 'suspended') c.resume()
    fn(c)
  } catch { /* el sonido nunca debe romper la app */ }
}

// Pago recibido: "cha-ching".
export function sonidoPago(): void {
  tocar((c) => {
    golpe(c, { inicio: 0, volumen: 0.18 })
    nota(c, { frecuencia: 1318.5, inicio: 0.08, duracion: 0.5, volumen: 0.18, tipo: 'triangle' }) // Mi6
    nota(c, { frecuencia: 1760, inicio: 0.16, duracion: 0.7, volumen: 0.16, tipo: 'triangle' }) // La6
    nota(c, { frecuencia: 2637, inicio: 0.16, duracion: 0.45, volumen: 0.05, tipo: 'sine' })
  })
}

// Fiado anotado: "pop" suave.
export function sonidoFiado(): void {
  tocar((c) => {
    nota(c, { frecuencia: 660, duracion: 0.12, volumen: 0.18, tipo: 'sine' })
    nota(c, { frecuencia: 990, inicio: 0.06, duracion: 0.16, volumen: 0.12, tipo: 'sine' })
  })
}

// Cliente registrado: campanita de tres notas.
export function sonidoAlta(): void {
  tocar((c) => {
    nota(c, { frecuencia: 784, duracion: 0.3, volumen: 0.14, tipo: 'triangle' }) // Sol5
    nota(c, { frecuencia: 988, inicio: 0.1, duracion: 0.3, volumen: 0.14, tipo: 'triangle' }) // Si5
    nota(c, { frecuencia: 1175, inicio: 0.2, duracion: 0.5, volumen: 0.14, tipo: 'triangle' }) // Re6
  })
}
