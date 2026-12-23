// Guarda primero en el dispositivo y sube después.
// Cada cambio lleva un id creado acá: repetir una subida nunca duplica.
import type { Color, Producto, Salida, Venta } from '../dominio/tipos.ts'
import { hoy } from '../dominio/fechas.ts'
import { ErrorDatos, ErrorRed, ErrorSesion, leer, leerTodo, rpc, subirFoto } from './api.ts'
import { pedir, TABLAS_LOCALES, todo, transaccion, type Pendiente, type Tabla } from './local.ts'

export type Resultado = 'ok' | 'sin_red' | 'sin_sesion'

/** Guarda la fila y el pendiente juntos: no puede quedar uno sin el otro. */
export const anotar = (tabla: Tabla, fila: Producto | Color | Venta | Salida, p: Pendiente) =>
  transaccion([tabla, 'cola'], (t) => { t(tabla).put(fila); t('cola').add(p) })

export async function marcarEliminado(tabla: Tabla, id: string, eliminado: boolean) {
  await transaccion([tabla, 'cola'], async (t) => {
    const fila = await pedir(t(tabla).get(id))
    if (fila) t(tabla).put({ ...fila, eliminado_en: eliminado ? new Date().toISOString() : null })
    t('cola').add({ fn: 'marcar_eliminado', args: { p_tabla: tabla, p_id: id, p_eliminado: eliminado }, ids: [id] })
  })
}

// Una sola subida o bajada a la vez, también entre pestañas.
let turno: Promise<unknown> = Promise.resolve()
const deAUno = <T>(f: () => Promise<T>): Promise<T> => {
  const r = turno.then(() => (globalThis.navigator?.locks ? (navigator.locks.request('ml_sincro', f) as Promise<T>) : f()))
  turno = r.catch(() => {})
  return r
}
const resultado = (e: unknown): Resultado => {
  if (e instanceof ErrorRed) return 'sin_red'
  if (e instanceof ErrorSesion) return 'sin_sesion'
  throw e
}

export const subir = (reintentarErrores = false) => deAUno(async (): Promise<Resultado> => {
  for (const p of await todo('cola')) {
    if (p.error && !reintentarErrores) continue
    try {
      if (p.foto) await subirFoto(p.foto.ruta, p.foto.datos)
      await rpc(p.fn, p.args)
      await transaccion(['cola'], (t) => { t('cola').delete(p.n!) })
    } catch (e) {
      // Un cambio que la base rechaza queda a la vista, y no traba a los que siguen.
      if (e instanceof ErrorDatos) await transaccion(['cola'], (t) => { t('cola').put({ ...p, error: e.message }) })
      else return resultado(e)
    }
  }
  return 'ok'
})

const VENTA = '*,renglones:venta_renglones(*),pagos:venta_pagos(*)'
export const ventasDe = (fecha: string) => leerTodo<Venta>(`ventas?select=${VENTA}&fecha=eq.${fecha}&eliminado_en=is.null`, 'fecha_hora.asc.nullsfirst,id')
export const salidasDe = (fecha: string) => leer<Salida>(`salidas?select=*&fecha=eq.${fecha}&eliminado_en=is.null&order=creado_en.desc`)

export type Extras = { vendidos: Record<string, number>; copia: string | null }

/** Baja lo necesario para trabajar: productos, ventas de hoy y salidas del mes. */
export const bajar = () => deAUno(async (): Promise<Resultado> => {
  try {
    const h = hoy()
    const [productos, colores, ventas, salidas, vendidos, copias] = await Promise.all([
      leerTodo<Producto>('productos?select=*,presentaciones(tipo,gramos,precio_kilo)&eliminado_en=is.null', 'id'),
      leerTodo<Color>('colores?select=id,nombre,hex,foto&eliminado_en=is.null', 'id'),
      ventasDe(h),
      leerTodo<Salida>(`salidas?select=*&fecha=gte.${h.slice(0, 8)}01&eliminado_en=is.null`, 'id'),
      rpc<{ producto_id: string; veces: number }[]>('mas_vendidos'),
      leer<{ fecha_hora: string }>('copias?select=fecha_hora&order=fecha_hora.desc&limit=1'),
    ])
    const extras: Extras = { vendidos: Object.fromEntries(vendidos.map((v) => [v.producto_id, v.veces])), copia: copias[0]?.fecha_hora ?? null }
    const nuevas = { productos, colores, ventas, salidas }
    await transaccion([...TABLAS_LOCALES, 'cola', 'meta'], async (t) => {
      // Lo que falta subir manda sobre lo que bajó.
      const mios = new Set((await pedir<Pendiente[]>(t('cola').getAll())).flatMap((p) => p.ids))
      for (const n of TABLAS_LOCALES) {
        for (const k of await pedir(t(n).getAllKeys())) if (!mios.has(String(k))) t(n).delete(k)
        for (const f of nuevas[n]) if (!mios.has(f.id)) t(n).put(f)
      }
      t('meta').put({ clave: 'extras', valor: extras })
      t('meta').put({ clave: 'bajado', valor: Date.now() })
    })
    return 'ok'
  } catch (e) { return resultado(e) }
})
