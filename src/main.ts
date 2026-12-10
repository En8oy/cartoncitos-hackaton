import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router/index'
import { marca, variablesMarca, paletaElegida } from './config/marca'
import './estilos.css'
import { desbloquearAudio } from './lib/sonidos'

// Aplica los colores y tipografías de la marca en :root.
// Con ?paleta=<nombre> se puede probar otra paleta sin tocar código.
const paleta = paletaElegida()
marca.colores = marca.paletas[paleta]
for (const [k, v] of Object.entries(variablesMarca())) {
  document.documentElement.style.setProperty(k, v)
}
document.documentElement.setAttribute('data-theme', 'marca')

desbloquearAudio()

createApp(App).use(createPinia()).use(router).mount('#app')
