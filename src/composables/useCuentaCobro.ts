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

  const listo = () => !!datos.value && deTienda === sesion.tienda?.id
  /** La tienda no puede cobrar porque su cuenta no está activa. Mientras carga es false. */
  const sinCuenta = computed(() => listo() && !datos.value!.es_demo && !datos.value!.activa)
  /** Tienda demo: se cobra de verdad, pero a la cuenta de pruebas. */
  const enPruebas = computed(() => listo() && datos.value!.es_demo)
  return { datos, cargar, registrar, sinCuenta, enPruebas }
}
