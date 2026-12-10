// Marca centralizada. ÚNICO lugar donde viven el nombre, los textos de marca,
// los colores y las tipografías. Cambiar este archivo cambia toda la app
// (también el <title>, el theme-color y el favicon, vía vite.config.js).
// No importa nada: lo leen tanto el navegador como vite.config.js.

/** Roles de color que define cada paleta (se publican como --marca-<rol-en-kebab>). */
export type RolColor =
  | 'primario' | 'primarioTexto'
  | 'secundario' | 'secundarioTexto'
  | 'acento' | 'acentoTexto'
  | 'neutro' | 'neutroTexto'
  | 'fondo' | 'superficie' | 'borde' | 'tinta' | 'tarjeta'
  | 'exito' | 'exitoTexto'
  | 'alerta' | 'alertaTexto'
  | 'error' | 'errorTexto'
  | 'info' | 'infoTexto'
  | 'portada' | 'portadaTexto' | 'portadaFigura'
  | 'caja' | 'cajaBorde'

/** Una paleta: un color CSS por cada rol. */
export type Paleta = Record<RolColor, string>

export type Forma = Record<'radioCaja' | 'radioCampo' | 'radioSelector', string>

export interface Tipografias {
  base: string
  titulo: string
  googleFonts: string
}

/** Plantillas de WhatsApp. Variables: {tienda} {cliente} {link} {saldo} */
export interface PlantillasWhatsapp {
  recordatorio: string
}

export interface Marca {
  nombre: string
  eslogan: string
  descripcion: string
  tarjeta: string
  tarjetaMi: string
  /** Nombre de la paleta por omisión (clave de `paletas`). */
  paleta: string
  paletas: Record<string, Paleta>
  /** Paleta activa. */
  colores: Paleta
  forma: Forma
  tipografias: Tipografias
  whatsapp: PlantillasWhatsapp
}

const datosMarca: Omit<Marca, 'colores'> = {
  nombre: 'Cartoncitos',
  eslogan: 'El fiado de tu tienda, ahora en tu celular',
  descripcion:
    'Cartoncitos lleva el cuaderno de tu tienda: anota el fiado, le avisa a tu cliente por WhatsApp y le cobra con CoDi el día que le toca.',

  // Cómo se llama la "tarjeta" del cliente en los textos de la app.
  tarjeta: 'cartoncito',
  tarjetaMi: 'Mi cartoncito',

  // Colores. Se publican como variables CSS --marca-<nombre-en-kebab>.
  // Paleta activa. Para probar otra sin tocar código: agrega ?paleta=<nombre>
  // a la URL (se recuerda en este navegador); ?paleta=reset vuelve a esta.
  paleta: 'noche',

  // Paletas disponibles. Cada una define los mismos roles; agrega las que quieras.
  //  primario   -> marca, barra, títulos, saldo
  //  secundario -> la acción principal (Probar demo, Cobrar con CoDi)
  //  acento     -> lo que hay que ver hoy (Paga hoy, Demo, resaltados)
  paletas: {
    // Lima pálido + pizarra + rojo cereza.
    lima: {
      primario: '#2f3e4e', // pizarra
      primarioTexto: '#f1f5d6',
      secundario: '#d9143f', // rojo cereza
      secundarioTexto: '#ffffff',
      acento: '#d6e18d', // lima pálido
      acentoTexto: '#2f3e4e',
      neutro: '#46566a',
      neutroTexto: '#f4f6ec',
      fondo: '#f7f9ea',
      superficie: '#edf2cf',
      borde: '#d9e0b0',
      tinta: '#2f3e4e',
      tarjeta: '#fdfdf6',
      exito: '#2e7d4f',
      exitoTexto: '#f0fdf4',
      alerta: '#b86e00',
      alertaTexto: '#1c1600',
      error: '#b3122f',
      errorTexto: '#fff1f3',
      info: '#2f5e8a',
      infoTexto: '#f0f7ff',
      portada: '#d6e18d', // fondo de la portada de la landing
      portadaTexto: '#2f3e4e',
      portadaFigura: '#2f3e4e', // esferas de adorno
      caja: '#f7f9ea', // fondo de las tarjetas
      cajaBorde: '#d9e0b0',
    },
    // Índigo 70% / hielo 20% / terracota 10%. El índigo domina en la marca
    // (portada, barras); dentro de la app el fondo es hielo para leer mejor.
    noche: {
      primario: '#121037', // índigo
      primarioTexto: '#daebf3',
      secundario: '#d07b47', // terracota: acción principal (texto índigo, no blanco)
      secundarioTexto: '#121037',
      acento: '#f6d9c4', // durazno (terracota claro): Paga hoy, Demo
      acentoTexto: '#121037',
      neutro: '#2c2a63',
      neutroTexto: '#daebf3',
      fondo: '#f4f9fc',
      superficie: '#e6f1f7',
      borde: '#c9dce7',
      tinta: '#121037',
      tarjeta: '#ffffff',
      exito: '#2f8f6b',
      exitoTexto: '#f0fdf7',
      alerta: '#b7791f',
      alertaTexto: '#1c1400',
      error: '#c42b4c', // frambuesa: vencidos, distinto del terracota
      errorTexto: '#fff1f4',
      info: '#2d5d8a',
      infoTexto: '#f0f7ff',
      portada: '#121037',
      portadaTexto: '#daebf3',
      portadaFigura: '#daebf3',
      caja: '#daebf3', // fondo de las tarjetas
      cajaBorde: '#daebf3',
    },
    // Lima + pizarra con la acción en azul cobalto; el rojo queda solo para vencidos.
    cobalto: {
      primario: '#2f3e4e',
      primarioTexto: '#f1f5d6',
      secundario: '#2f5bea', // azul cobalto
      secundarioTexto: '#ffffff',
      acento: '#d6e18d',
      acentoTexto: '#2f3e4e',
      neutro: '#46566a',
      neutroTexto: '#f4f6ec',
      fondo: '#f7f9ea',
      superficie: '#edf2cf',
      borde: '#d9e0b0',
      tinta: '#2f3e4e',
      tarjeta: '#fdfdf6',
      exito: '#2e7d4f',
      exitoTexto: '#f0fdf4',
      alerta: '#b86e00',
      alertaTexto: '#1c1600',
      error: '#d9143f', // cereza: vencidos y errores
      errorTexto: '#fff1f3',
      info: '#2f5e8a',
      infoTexto: '#f0f7ff',
      portada: '#d6e18d', // fondo de la portada de la landing
      portadaTexto: '#2f3e4e',
      portadaFigura: '#2f3e4e', // esferas de adorno
      caja: '#f7f9ea', // fondo de las tarjetas
      cajaBorde: '#d9e0b0',
    },
    // Lima + pizarra con la acción en rojo tomate (más cálido, de tiendita).
    tomate: {
      primario: '#2f3e4e',
      primarioTexto: '#f1f5d6',
      secundario: '#d23f22', // rojo tomate
      secundarioTexto: '#ffffff',
      acento: '#d6e18d',
      acentoTexto: '#2f3e4e',
      neutro: '#46566a',
      neutroTexto: '#f4f6ec',
      fondo: '#f7f9ea',
      superficie: '#edf2cf',
      borde: '#d9e0b0',
      tinta: '#2f3e4e',
      tarjeta: '#fdfdf6',
      exito: '#2e7d4f',
      exitoTexto: '#f0fdf4',
      alerta: '#b86e00',
      alertaTexto: '#1c1600',
      error: '#a3122b',
      errorTexto: '#fff1f3',
      info: '#2f5e8a',
      infoTexto: '#f0f7ff',
      portada: '#d6e18d', // fondo de la portada de la landing
      portadaTexto: '#2f3e4e',
      portadaFigura: '#2f3e4e', // esferas de adorno
      caja: '#f7f9ea', // fondo de las tarjetas
      cajaBorde: '#d9e0b0',
    },
    // Azul y verde: azul de marca, verde para el dinero que entra.
    azul: {
      primario: '#2742b5',
      primarioTexto: '#f5f7ff',
      secundario: '#0e7a5a',
      secundarioTexto: '#ecfdf5',
      acento: '#f2c230',
      acentoTexto: '#241c05',
      neutro: '#3b3f52',
      neutroTexto: '#f8f8fb',
      fondo: '#fffcf5',
      superficie: '#f6efe0',
      borde: '#e6dcc6',
      tinta: '#1e2233',
      tarjeta: '#fffdf8',
      exito: '#15803d',
      exitoTexto: '#f0fdf4',
      alerta: '#c77700',
      alertaTexto: '#1c1600',
      error: '#c0322b',
      errorTexto: '#fef2f2',
      info: '#1d6fa8',
      infoTexto: '#f0f9ff',
      portada: '#f2c230', // fondo de la portada de la landing
      portadaTexto: '#1e2233',
      portadaFigura: '#2742b5', // esferas de adorno
      caja: '#fffcf5', // fondo de las tarjetas
      cajaBorde: '#e6dcc6',
    },
  },

  // Forma: botones y campos en píldora, tarjetas muy redondeadas.
  forma: {
    radioCaja: '1.5rem',
    radioCampo: '999px',
    radioSelector: '999px',
  },

  tipografias: {
    base: "'Archivo', system-ui, -apple-system, 'Segoe UI', sans-serif",
    titulo: "'Archivo', system-ui, sans-serif",
    googleFonts:
      'https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&display=swap',
  },

  // Plantillas de WhatsApp. Variables: {tienda} {cliente} {link} {saldo}
  whatsapp: {
    recordatorio:
      'Hola {cliente}, te saluda {tienda}. Hoy toca tu abono; tu saldo es de {saldo}. Puedes pagar con CoDi aquí: {link}',
  },
}

// Colores de la paleta activa (los usa vite.config.js y el resto de la app).
// Object.assign agrega `colores` al mismo objeto (misma forma que antes).
export const marca: Marca = Object.assign(datosMarca, { colores: datosMarca.paletas[datosMarca.paleta] })

const aKebab = (s: string): string => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())

// Devuelve { '--marca-primario': '#...', ... } (colores, tipografías y forma).
export function variablesMarca(m: Marca = marca, colores: Paleta = m.colores): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const [k, v] of Object.entries(colores)) vars[`--marca-${aKebab(k)}`] = v
  for (const [k, v] of Object.entries(m.forma)) vars[`--marca-${aKebab(k)}`] = v
  vars['--marca-fuente-base'] = m.tipografias.base
  vars['--marca-fuente-titulo'] = m.tipografias.titulo
  return vars
}

// Paleta elegida en este navegador con ?paleta=<nombre> (para probar combinaciones).
export function paletaElegida(m: Marca = marca): string {
  try {
    const q = new URLSearchParams(location.search).get('paleta')
    if (q === 'reset') localStorage.removeItem('paleta')
    else if (q && m.paletas[q]) localStorage.setItem('paleta', q)
    const guardada = localStorage.getItem('paleta')
    return guardada && m.paletas[guardada] ? guardada : m.paleta
  } catch {
    return m.paleta
  }
}

// Texto CSS ":root{...}" para inyectarlo en index.html antes de que cargue la app.
export function cssMarca(m: Marca = marca): string {
  const cuerpo = Object.entries(variablesMarca(m))
    .map(([k, v]) => `${k}:${v}`)
    .join(';')
  return `:root{${cuerpo}}`
}

// Favicon SVG: cuadro del color primario con un círculo del acento.
export function faviconMarca(m: Marca = marca): string {
  const c = m.colores
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="16" fill="${c.primario}"/><circle cx="32" cy="32" r="13" fill="${c.acento}"/><circle cx="44" cy="44" r="5" fill="${c.secundario}"/></svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

export default marca
