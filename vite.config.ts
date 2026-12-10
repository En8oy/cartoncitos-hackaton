import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { marca, cssMarca, faviconMarca } from './src/config/marca'

// Inyecta nombre, colores, tipografías y favicon de la marca en index.html.
function marcaEnHtml(): Plugin {
  return {
    name: 'marca-en-html',
    transformIndexHtml(html: string) {
      return {
        html: html.replace(/<title>.*?<\/title>/, `<title>${marca.nombre}</title>`),
        tags: [
          { tag: 'meta', attrs: { name: 'description', content: marca.descripcion }, injectTo: 'head' },
          { tag: 'meta', attrs: { name: 'theme-color', content: marca.colores.primario }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'icon', href: faviconMarca() }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.googleapis.com' }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'stylesheet', href: marca.tipografias.googleFonts }, injectTo: 'head' },
          { tag: 'style', children: cssMarca(), injectTo: 'head' },
        ],
      }
    },
  }
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), marcaEnHtml()],
})
