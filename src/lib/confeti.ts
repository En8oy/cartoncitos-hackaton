import confetti from 'canvas-confetti'
import { marca } from '../config/marca'
import { sonidoPago, sonidoFiado, sonidoAlta } from './sonidos'

// Celebraciones (confeti + sonido) con los colores de la paleta activa. Respeta "reducir movimiento".
const colores = (): string[] => {
  const c = marca.colores
  return [c.secundario, c.acento, c.exito, c.portadaTexto || c.primarioTexto, c.primario]
}
const base = (): confetti.Options => ({ colors: colores(), disableForReducedMotion: true, zIndex: 9999 })

// Un <dialog> abierto vive en la "capa superior" del navegador, encima de cualquier
// z-index. Si hay uno, el confeti se dibuja en un canvas dentro de ese diálogo.
function lanzador(): typeof confetti | confetti.CreateTypes {
  const dlg = document.querySelector('dialog[open]')
  if (!dlg) return confetti
  const canvas = document.createElement('canvas')
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '9999' })
  dlg.appendChild(canvas)
  const disparar = confetti.create(canvas, { resize: true, disableForReducedMotion: true })
  setTimeout(() => { disparar.reset(); canvas.remove() }, 6000)
  return disparar
}

// Pago recibido: cañonazos desde los dos lados y una lluvia final.
export function celebrarPago(): void {
  sonidoPago()
  const disparar = lanzador()
  const fin = Date.now() + 900
  ;(function cuadro() {
    disparar({ ...base(), particleCount: 6, angle: 60, spread: 70, startVelocity: 55, origin: { x: 0, y: 0.75 } })
    disparar({ ...base(), particleCount: 6, angle: 120, spread: 70, startVelocity: 55, origin: { x: 1, y: 0.75 } })
    if (Date.now() < fin) requestAnimationFrame(cuadro)
  })()
  setTimeout(() => disparar({ ...base(), particleCount: 140, spread: 100, startVelocity: 35, origin: { y: 0.35 } }), 350)
}

// Fiado anotado: un estallido corto en el centro.
export function celebrarFiado(): void {
  sonidoFiado()
  lanzador()({ ...base(), particleCount: 70, spread: 70, startVelocity: 32, scalar: 0.9, origin: { y: 0.6 } })
}

// Cliente registrado: estrellas.
export function celebrarAlta(): void {
  sonidoAlta()
  lanzador()({ ...base(), particleCount: 50, spread: 90, startVelocity: 28, shapes: ['star'], scalar: 1.1, origin: { y: 0.55 } })
}
