// Lo que se guarda en el dispositivo para trabajar sin internet (IndexedDB).
import type { Color, Producto, Salida, Venta } from '../dominio/tipos.ts'

/** Un cambio que falta subir. `ids` son las filas que toca. */
export type Pendiente = {
  n?: number; fn: string; args: Record<string, unknown>; ids: string[]
  foto?: { ruta: string; datos: Blob }; error?: string
}
type Filas = { productos: Producto; colores: Color; ventas: Venta; salidas: Salida; cola: Pendiente; meta: { clave: string; valor: unknown } }
export type Tabla = 'productos' | 'colores' | 'ventas' | 'salidas'
export const TABLAS_LOCALES: Tabla[] = ['productos', 'colores', 'ventas', 'salidas']

const NOMBRE = 'mundolana'
let abierta: Promise<IDBDatabase> | undefined

const abrir = () => (abierta ??= new Promise((ok, mal) => {
  const r = indexedDB.open(NOMBRE, 2)
  r.onupgradeneeded = () => {
    // Al pasar de una versión a otra solo se crea lo que falta: lo guardado sigue ahí.
    const crear = (t: string, op: IDBObjectStoreParameters) => { if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t, op) }
    for (const t of TABLAS_LOCALES) crear(t, { keyPath: 'id' })
    crear('cola', { keyPath: 'n', autoIncrement: true })
    crear('meta', { keyPath: 'clave' })
  }
  r.onsuccess = () => {
    // Si otra pestaña borra los datos al cerrar sesión, no hay que trabarla.
    r.result.onversionchange = () => { r.result.close(); abierta = undefined }
    ok(r.result)
  }
  r.onerror = () => { abierta = undefined; mal(r.error) }
}))

export const pedir = <T>(r: IDBRequest<T>) => new Promise<T>((ok, mal) => {
  r.onsuccess = () => ok(r.result)
  r.onerror = () => mal(r.error)
})

/** Todo lo que se hace adentro queda guardado junto, o no queda nada. Termina recién cuando está en el disco. */
export async function transaccion<T>(tablas: (keyof Filas)[], f: (t: (n: keyof Filas) => IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await abrir()
  const tx = db.transaction(tablas, 'readwrite')
  const fin = new Promise<void>((ok, mal) => {
    tx.oncomplete = () => ok()
    tx.onabort = tx.onerror = () => mal(tx.error ?? new Error('No se pudo guardar en este dispositivo'))
  })
  fin.catch(() => {})
  let r: T
  try { r = await f((n) => tx.objectStore(n)) } catch (e) {
    try { tx.abort() } catch { /* ya había terminado */ }
    throw e
  }
  await fin
  return r
}

export async function todo<K extends keyof Filas>(tabla: K): Promise<Filas[K][]> {
  return pedir((await abrir()).transaction(tabla).objectStore(tabla).getAll())
}
export async function leerMeta<T>(clave: string): Promise<T | undefined> {
  return (await pedir((await abrir()).transaction('meta').objectStore('meta').get(clave)))?.valor
}
export const guardarMeta = (clave: string, valor: unknown) =>
  transaccion(['meta'], (t) => { t('meta').put({ clave, valor }) })

/** Borra todo. Con `dejarPendientes`, conserva lo que todavía no se subió. */
export async function vaciar(dejarPendientes = false) {
  if (dejarPendientes) {
    await transaccion([...TABLAS_LOCALES, 'cola', 'meta'], async (t) => {
      const ids = new Set((await pedir<Pendiente[]>(t('cola').getAll())).flatMap((p) => p.ids))
      for (const n of TABLAS_LOCALES) {
        for (const k of await pedir(t(n).getAllKeys())) if (!ids.has(String(k))) t(n).delete(k)
      }
      t('meta').clear()
    })
    return
  }
  await transaccion([...TABLAS_LOCALES, 'cola', 'meta'], (t) => { for (const n of [...TABLAS_LOCALES, 'cola', 'meta'] as const) t(n).clear() })
  ;(await abrir()).close()
  abierta = undefined
  await new Promise<void>((ok) => {
    const r = indexedDB.deleteDatabase(NOMBRE)
    r.onsuccess = r.onerror = r.onblocked = () => ok()
  })
}
