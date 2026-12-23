// Lo que ven las pantallas. Se lee del dispositivo al abrir y se refresca con cada cambio.
import { useLayoutEffect, useState } from 'preact/hooks'
import * as api from './datos/api.ts'
import { leerMeta, todo, vaciar, type Pendiente, type Tabla } from './datos/local.ts'
import { anotar, bajar, marcarEliminado, subir, type Extras, type Resultado } from './datos/sincro.ts'
import type { Color, Producto, Salida, Venta } from './dominio/tipos.ts'

export const estado = {
  productos: [] as Producto[], colores: [] as Color[], ventas: [] as Venta[], salidas: [] as Salida[], cola: [] as Pendiente[],
  extras: { vendidos: {}, copia: null } as Extras,
  adentro: false, bajado: 0, conexion: 'ok' as Resultado, motivo: '',
  aviso: null as null | { texto: string; deshacer?: () => void; error?: boolean },
}
const oyentes = new Set<() => void>()
export const cambio = () => { for (const f of oyentes) f() }
export function usarEstado() {
  const [, set] = useState(0)
  // Con useEffect se perdían los cambios que llegaban antes del primer dibujo.
  useLayoutEffect(() => {
    const f = () => set((n) => n + 1)
    oyentes.add(f)
    return () => { oyentes.delete(f) }
  }, [])
  return estado
}

let reloj: ReturnType<typeof setTimeout>
export function avisar(texto: string, op: { deshacer?: () => void; error?: boolean } = {}) {
  clearTimeout(reloj)
  estado.aviso = { texto, ...op }
  reloj = setTimeout(() => { estado.aviso = null; cambio() }, op.deshacer || op.error ? 8000 : 3500)
  cambio()
}
export const cerrarAviso = () => { clearTimeout(reloj); estado.aviso = null; cambio() }

const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('mundolana') : null
if (canal) canal.onmessage = (e) => (e.data === 'salir' ? location.reload() : void recargar(false))

export async function recargar(avisarOtras = true) {
  const [productos, colores, ventas, salidas, cola, extras, bajado] = await Promise.all([
    todo('productos'), todo('colores'), todo('ventas'), todo('salidas'), todo('cola'), leerMeta<Extras>('extras'), leerMeta<number>('bajado')])
  const vivos = <T extends { eliminado_en?: string | null }>(x: T[]) => x.filter((f) => !f.eliminado_en)
  Object.assign(estado, { productos: vivos(productos), colores: vivos(colores).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), ventas: vivos(ventas), salidas: vivos(salidas), cola, bajado: bajado ?? 0 })
  if (extras) estado.extras = extras
  cambio()
  if (avisarOtras) canal?.postMessage('cambio')
}

/** Sube lo pendiente y, si hace falta, baja lo nuevo. */
export async function sincronizar(op: { bajar?: boolean; reintentarErrores?: boolean } = {}): Promise<Resultado> {
  if (!estado.adentro) return 'sin_sesion'
  let r = await subir(op.reintentarErrores)
  if (r === 'ok' && (op.bajar ?? Date.now() - estado.bajado > 120_000)) r = await bajar()
  if (!estado.adentro) return r
  estado.conexion = r
  if (r === 'sin_sesion') { // venció o la cerraron desde otro dispositivo: se borra todo menos lo que falta subir
    api.olvidarSesion()
    await vaciar(true)
    estado.adentro = false
    estado.motivo = 'La sesión se cerró. Entrá de nuevo.'
  }
  await recargar()
  return r
}
const enFondo = () => void sincronizar().catch((e) => avisar(String((e as Error).message), { error: true }))

export async function guardar(tabla: Tabla, fila: Producto | Color | Venta | Salida, p: Omit<Pendiente, 'ids'>) {
  await anotar(tabla, fila, { ...p, ids: [fila.id] })
  await recargar()
  enFondo()
}
export async function eliminar(tabla: Tabla, id: string, que: string, alCambiar: () => void = () => {}) {
  const marcar = async (si: boolean) => { await marcarEliminado(tabla, id, si); await recargar(); enFondo(); alCambiar() }
  await marcar(true)
  avisar(`${que}: eliminado`, { deshacer: () => void marcar(false).then(() => avisar('Listo, volvió')) })
}

export async function iniciar() {
  estado.adentro = api.sesion() !== null
  if (estado.adentro) await recargar(false)
  cambio()
  enFondo()
  addEventListener('online', enFondo)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) enFondo() })
  setInterval(() => { cambio(); if (!document.hidden || estado.cola.length) enFondo() }, 60_000)
  // Pide que el navegador no borre lo guardado si le falta espacio.
  void navigator.storage?.persist?.()
}
export async function alEntrar() {
  Object.assign(estado, { adentro: true, motivo: '', bajado: 0 })
  await recargar()
  await sincronizar({ bajar: true })
}
/** Sale y borra lo guardado. Si queda algo sin subir y no se confirma, no sale. */
export async function cerrarSesion(perderPendientes = false): Promise<'salio' | 'quedan_pendientes'> {
  if (!perderPendientes) {
    await subir(true)
    await recargar()
    if (estado.cola.length) return 'quedan_pendientes'
  }
  estado.adentro = false
  await api.salir()
  await vaciar()
  canal?.postMessage('salir')
  location.hash = ''
  location.reload()
  return 'salio'
}
