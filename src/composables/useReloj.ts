import { ref, onMounted, onUnmounted, type Ref } from 'vue'

// Un "ahora" reactivo que avanza cada `ms` (para cuentas regresivas y ventanas de 10 min).
export function useReloj(ms = 1000): Ref<number> {
  const ahora = ref(Date.now())
  let t: ReturnType<typeof setInterval> | undefined
  onMounted(() => { t = setInterval(() => (ahora.value = Date.now()), ms) })
  onUnmounted(() => clearInterval(t))
  return ahora
}
