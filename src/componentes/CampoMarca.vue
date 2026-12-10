<script setup lang="ts">
import { ref, computed, useId, useAttrs } from 'vue'
import type { InputHTMLAttributes, StyleValue } from 'vue'

// Campo de texto estilo cartel: etiqueta chica arriba, texto grande sobre una
// línea, y una barra del color de acción que cruza al enfocar.
// type="select" pinta un <select> con las <option> del slot por defecto.
// class y style quedan en el contenedor; los demás atributos (maxlength,
// required, autofocus, aria-label…) llegan directo al <input>/<select>.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    etiqueta: string
    opcional?: boolean
    /** Tipo del <input>, o 'select' para pintar un <select>. */
    type?: string
    placeholder?: string
    autocomplete?: string
    inputmode?: InputHTMLAttributes['inputmode']
    ayuda?: string
    prefijo?: string
  }>(),
  {
    opcional: false,
    type: 'text',
    placeholder: '',
    autocomplete: undefined,
    inputmode: undefined,
    ayuda: '',
    prefijo: '',
  },
)
const modelo = defineModel<string | number>({ default: '' })

const attrs = useAttrs()
// Se llama desde la plantilla para que siga los cambios de atributos.
function attrsCampo() {
  const { class: _c, style: _s, ...resto } = attrs
  return resto
}

const id = useId()
const visible = ref(false)
const esContrasena = computed(() => props.type === 'password')
const esSelect = computed(() => props.type === 'select')
const tipo = computed(() => (esContrasena.value && visible.value ? 'text' : props.type))
</script>

<template>
  <div class="campo" :class="attrs.class" :style="(attrs.style as StyleValue)">
    <label :for="id" class="campo-etiqueta">
      <span class="campo-marca" aria-hidden="true"></span>
      {{ etiqueta }}<span v-if="opcional" class="campo-opcional"> · opcional</span>
    </label>
    <div class="campo-fila">
      <span v-if="prefijo" class="campo-prefijo" aria-hidden="true">{{ prefijo }}</span>
      <select
        v-if="esSelect"
        :id="id"
        v-model="modelo"
        v-bind="attrsCampo()"
        class="campo-input campo-select"
      >
        <slot />
      </select>
      <input
        v-else
        :id="id"
        v-model="modelo"
        v-bind="attrsCampo()"
        :type="tipo"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :inputmode="inputmode"
        class="campo-input"
      />
      <span v-if="esSelect" class="campo-flecha" aria-hidden="true"></span>
      <button
        v-if="esContrasena"
        type="button"
        class="campo-ver"
        :aria-label="visible ? 'Ocultar contraseña' : 'Ver contraseña'"
        @click="visible = !visible"
      >{{ visible ? 'Ocultar' : 'Ver' }}</button>
    </div>
    <span class="campo-linea" aria-hidden="true"></span>
    <p v-if="ayuda" class="campo-ayuda">{{ ayuda }}</p>
  </div>
</template>

<style scoped>
.campo {
  position: relative;
}

.campo-etiqueta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  opacity: 0.65;
  transition: opacity 0.2s;
}
.campo-opcional {
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: none;
}
.campo-marca {
  width: 0;
  height: 0.55rem;
  background: var(--marca-secundario);
  transition: width 0.2s;
}

.campo-fila {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border-bottom: 2px solid color-mix(in oklab, currentColor 30%, transparent);
}

.campo-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: 0;
  outline: none;
  padding: 0.35rem 0 0.55rem;
  font-family: var(--marca-fuente-titulo);
  font-size: 1.35rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: inherit;
}
.campo-prefijo {
  font-family: var(--marca-fuente-titulo);
  font-size: 1.35rem;
  font-weight: 700;
  opacity: 0.45;
  margin-right: -0.25rem;
}

.campo-select {
  appearance: none;
  cursor: pointer;
  padding-right: 1.5rem;
}
.campo-select option {
  font-family: inherit;
  font-size: 1rem;
  font-weight: 500;
}
.campo-flecha {
  pointer-events: none;
  width: 0.6rem;
  height: 0.6rem;
  margin-left: -1.3rem;
  margin-right: 0.3rem;
  border-right: 2.5px solid currentColor;
  border-bottom: 2.5px solid currentColor;
  transform: translateY(-0.2rem) rotate(45deg);
  opacity: 0.6;
}

.campo-input::placeholder {
  color: currentColor;
  opacity: 0.3;
  font-weight: 500;
}
/* Autocompletado del navegador sin fondo amarillo */
.campo-input:-webkit-autofill {
  -webkit-text-fill-color: currentColor;
  transition: background-color 9999s;
}

.campo-ver {
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  padding: 0.25rem 0.5rem;
  border-radius: 999px;
  border: 2px solid var(--marca-secundario);
}
.campo-ver:hover {
  background: var(--marca-secundario);
  color: var(--marca-secundario-texto);
}

/* Barra de acción que cruza al enfocar */
.campo-linea {
  position: absolute;
  left: 0;
  right: 0;
  height: 3px;
  margin-top: -2.5px;
  background: var(--marca-secundario);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.campo:focus-within .campo-etiqueta { opacity: 1; }
.campo:focus-within .campo-marca { width: 0.55rem; }
.campo:focus-within .campo-linea { transform: scaleX(1); }

.campo-ayuda {
  margin-top: 0.4rem;
  font-size: 0.8rem;
  opacity: 0.65;
}

@media (prefers-reduced-motion: reduce) {
  .campo-linea, .campo-marca { transition: none; }
}
</style>
