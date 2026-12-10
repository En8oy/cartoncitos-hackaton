import { computed, ref } from 'vue'
import { cuentaCobro as pedir, type EstadoCuentaCobro, type NuevaCuenta } from '../lib/api'
import { useSesion } from '../stores/sesion'

// La cuenta donde la tienda recibe sus cobros. Se comparte entre Ajustes, el tablero y la
// ventana de cobro; se vuelve a pedir si cambia la tienda con sesión.
const datos = ref<EstadoCuentaCobro | null>(null)
let deTienda: string | null = null

export function useCuentaCobro() {
  const sesion = useSesion()

  async function cargar(forzar = false): Promise<void> {
    const id = sesion.tienda?.id ?? null
    if (!id) return
    if (deTienda !== id) datos.value = null
    else if (datos.value && !forzar) return
    const r = await pedir({ accion: 'ver' })
    if (sesion.tienda?.id !== id) return // cambió de tienda mientras respondía
    datos.value = r
    deTienda = id
  }

  async function registrar(c: NuevaCuenta): Promise<void> {
    const id = sesion.tienda?.id ?? null
    datos.value = await pedir({ accion: 'registrar', ...c })
    deTienda = id
  }

  /** Ya se sabe que los cobros NO llegan a la tienda. Mientras carga es false. */
  const enPruebas = computed(() => !!datos.value && deTienda === sesion.tienda?.id && !datos.value.activa)
  return { datos, cargar, registrar, enPruebas }
}
