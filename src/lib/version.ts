import type { Router } from 'vue-router'

// Al publicar, los archivos de la versión anterior dejan de existir: una pestaña que seguía
// abierta no puede cargar pantallas nuevas. Dos defensas, siempre al cambiar de pantalla
// para no borrar lo que alguien esté escribiendo:
//  1. Si se detecta una versión nueva, la siguiente navegación recarga la página.
//  2. Si una pantalla no carga, se recarga en esa misma dirección (una vez por minuto).
const CADA_MS = 5 * 60 * 1000
const LLAVE = 'cartoncitos:recarga'
const archivo = (html: string) => html.match(/\/assets\/index-[\w-]+\.js/)?.[0] ?? null

export function vigilarVersion(router: Router): void {
  if (import.meta.env.DEV) return
  const actual = archivo(document.documentElement.outerHTML)
  let hayNueva = false
  let ultima = Date.now()

  async function revisar() {
    if (hayNueva || document.visibilityState !== 'visible' || Date.now() - ultima < CADA_MS) return
    ultima = Date.now()
    try {
      const r = await fetch('/', { cache: 'no-store' })
      const publicado = r.ok ? archivo(await r.text()) : null
      if (actual && publicado && publicado !== actual) hayNueva = true
    } catch { /* sin internet: se revisa después */ }
  }
  document.addEventListener('visibilitychange', revisar)
  setInterval(revisar, CADA_MS)

  router.beforeEach((to, from) => {
    if (!hayNueva || to.path === from.path) return true
    window.location.assign(to.fullPath)
    return false
  })

  router.onError((e, to) => {
    if (!/dynamically imported module|Importing a module script failed|error loading dynamically/i.test(String((e as Error)?.message))) return
    let antes = 0
    try {
      antes = Number(sessionStorage.getItem(LLAVE)) || 0
      sessionStorage.setItem(LLAVE, String(Date.now()))
    } catch { return } // sin memoria no hay cómo evitar un ciclo de recargas
    if (Date.now() - antes > 60_000) window.location.assign(to.fullPath)
  })
}
