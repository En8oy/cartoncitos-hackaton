import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useSesion } from '../stores/sesion'
import { marca } from '../config/marca'

declare module 'vue-router' {
  interface RouteMeta {
    /** Título de la pestaña ('' = solo la marca). */
    titulo?: string
    /** Diseño ancho en el layout de la tienda. */
    ancho?: 'amplio'
    requiereSesion?: boolean
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'inicio', component: () => import('../paginas/Landing.vue'), meta: { titulo: '' } },
  { path: '/entrar', name: 'entrar', component: () => import('../paginas/Entrar.vue'), meta: { titulo: 'Entrar' } },
  { path: '/registro', name: 'registro', component: () => import('../paginas/Registro.vue'), meta: { titulo: 'Registra tu tienda' } },
  {
    path: '/tienda',
    component: () => import('../tienda/LayoutTienda.vue'),
    meta: { requiereSesion: true },
    children: [
      { path: '', name: 'deudores', component: () => import('../tienda/Deudores.vue'), meta: { titulo: 'Inicio', ancho: 'amplio' } },
      { path: 'clientes/nuevo', name: 'cliente-nuevo', component: () => import('../tienda/ClienteNuevo.vue'), meta: { titulo: 'Nuevo cliente' } },
      { path: 'clientes/:id', name: 'cliente', component: () => import('../tienda/ClienteDetalle.vue'), props: true, meta: { titulo: 'Cliente', ancho: 'amplio' } },
      { path: 'cobro/:id', name: 'cobro', component: () => import('../tienda/Cobro.vue'), props: true, meta: { titulo: 'Cobro' } },
      { path: 'ajustes', name: 'ajustes', component: () => import('../tienda/Ajustes.vue'), meta: { titulo: 'Ajustes', ancho: 'amplio' } },
    ],
  },
  { path: '/mapa', name: 'mapa', component: () => import('../paginas/Mapa.vue'), meta: { titulo: 'Mapa de tiendas' } },
  { path: '/privacidad', name: 'privacidad', component: () => import('../paginas/Privacidad.vue'), meta: { titulo: 'Aviso de privacidad' } },
  { path: '/c/:token', name: 'mi-cartoncito', component: () => import('../cliente/MiCartoncito.vue'), props: true, meta: { titulo: marca.tarjetaMi } },
  { path: '/c/:token/cobro/:id', name: 'pago-cliente', component: () => import('../cliente/PagoCliente.vue'), props: true, meta: { titulo: 'Tu pago' } },
  { path: '/:pathMatch(.*)*', name: 'no-encontrado', component: () => import('../paginas/NoEncontrado.vue'), meta: { titulo: 'No encontrado' } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach(async (to) => {
  const esPublica = to.path.startsWith('/c/') || to.name === 'privacidad'
  if (esPublica) return true

  const sesion = useSesion()
  await sesion.iniciar()

  const requiere = to.matched.some((r) => r.meta.requiereSesion)
  if (requiere && !sesion.usuario) return { name: 'entrar', query: { siguiente: to.fullPath } }

  // Con sesión: sin tienda -> registro; con tienda, inicio/registro -> deudores.
  if (sesion.usuario && sesion.tiendaCargada) {
    if (!sesion.tienda && to.name !== 'registro') {
      if (requiere || to.name === 'entrar') return { name: 'registro' }
    }
    if (sesion.tienda && (to.name === 'registro' || to.name === 'entrar')) return { name: 'deudores' }
  }
  return true
})

router.afterEach((to) => {
  const t = to.meta.titulo
  document.title = t ? `${t} · ${marca.nombre}` : `${marca.nombre} · ${marca.eslogan}`
})

export default router
