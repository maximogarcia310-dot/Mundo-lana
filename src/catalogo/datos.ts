// El catálogo lee una sola cosa: la vista pública `catalogo`, que no trae precios.
// Nunca manda la sesión, ni siquiera si en ese dispositivo hay una abierta.
export type Color = { nombre: string; hex: string; foto: string | null }
export type Hilado = { id: string; nombre: string; descripcion: string; foto: string | null; novedad: boolean; colores: Color[] }

const URL_API = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
export const urlFoto = (ruta: string) => `${URL_API}/storage/v1/object/public/catalogo/${ruta}`

export async function traerHilados(): Promise<Hilado[]> {
  if (!URL_API) throw new Error('Falta conectar la base')
  const r = await fetch(`${URL_API}/rest/v1/catalogo?select=id,nombre,descripcion,foto,novedad,colores&order=nombre`, {
    headers: { apikey: import.meta.env.VITE_SUPABASE_KEY ?? '' }, credentials: 'omit', signal: AbortSignal.timeout(15000),
  })
  const filas: unknown = r.ok ? await r.json() : null
  if (!Array.isArray(filas)) throw new Error('El catálogo no respondió')
  return (filas as Hilado[]).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}
