// Conexión con Supabase. Solo usa la clave pública: la seguridad la dan las reglas de la base.
export type Sesion = { acceso: string; refresco: string; vence: number; correo: string; uid: string }

let URL_API = ''
let CLAVE = ''
export const configurar = (url: string, clave: string) => { URL_API = url.replace(/\/$/, ''); CLAVE = clave }
export const configurada = () => Boolean(URL_API && CLAVE)
export const urlFoto = (ruta: string) => `${URL_API}/storage/v1/object/public/catalogo/${ruta}`

/** No hay internet, o contestó otra cosa que no es la base. Hay que reintentar. */
export class ErrorRed extends Error {}
/** La sesión ya no sirve: venció, se cerró desde otro lado o no tiene permiso. */
export class ErrorSesion extends Error {}
/** La base entendió el pedido y lo rechazó. Reintentar no sirve. */
export class ErrorDatos extends Error {
  codigo: string
  constructor(mensaje: string, codigo = '') { super(mensaje); this.codigo = codigo }
}

const LLAVE = 'ml_sesion'
export function sesion(): Sesion | null {
  try { return JSON.parse(localStorage.getItem(LLAVE) ?? 'null') } catch { return null }
}
const guardarSesion = (s: Sesion | null) => {
  if (s) localStorage.setItem(LLAVE, JSON.stringify(s))
  else localStorage.removeItem(LLAVE)
}
export const olvidarSesion = () => guardarSesion(null)

type Respuesta = { estado: number; datos: any }
async function crudo(metodo: string, ruta: string, op: { token?: string; cuerpo?: unknown; cab?: Record<string, string>; espera?: number } = {}): Promise<Respuesta> {
  const archivo = op.cuerpo instanceof Blob
  let r: Response, texto: string
  try {
    r = await fetch(URL_API + ruta, {
      method: metodo, cache: 'no-store', signal: AbortSignal.timeout(op.espera ?? 15000),
      headers: {
        apikey: CLAVE, ...(op.token ? { authorization: `Bearer ${op.token}` } : {}),
        ...(op.cuerpo === undefined ? {} : { 'content-type': archivo ? (op.cuerpo as Blob).type : 'application/json' }), ...op.cab,
      },
      body: op.cuerpo === undefined ? undefined : archivo ? (op.cuerpo as Blob) : JSON.stringify(op.cuerpo),
    })
    texto = await r.text()
  } catch { throw new ErrorRed('Sin conexión') }
  if (r.status >= 500 || r.status === 429 || r.status === 408) throw new ErrorRed('La base no responde')
  let datos: unknown = null
  // Un wifi que pide aceptar condiciones contesta 200 con una página: no es la base.
  if (texto) try { datos = JSON.parse(texto) } catch { throw new ErrorRed('Respuesta desconocida') }
  return { estado: r.status, datos }
}

const aSesion = (d: any): Sesion => ({
  acceso: d.access_token, refresco: d.refresh_token, vence: Date.now() + d.expires_in * 1000,
  correo: d.user?.email ?? sesion()?.correo ?? '', uid: d.user?.id ?? sesion()?.uid ?? '',
})

// Entre pestañas se renueva de a una: el permiso de renovación sirve una sola vez.
const conCandado = <T>(nombre: string, f: () => Promise<T>): Promise<T> =>
  globalThis.navigator?.locks ? navigator.locks.request(nombre, f) as Promise<T> : f()

async function token(forzar?: string): Promise<string> {
  const s = sesion()
  if (!s) throw new ErrorSesion('Hay que entrar de nuevo')
  if (forzar ? s.acceso !== forzar : s.vence - 60_000 > Date.now()) return s.acceso
  return conCandado('ml_refresco', async () => {
    const otra = sesion()
    if (!otra) throw new ErrorSesion('Hay que entrar de nuevo')
    if (otra.acceso !== s.acceso) return otra.acceso
    const r = await crudo('POST', '/auth/v1/token?grant_type=refresh_token', { cuerpo: { refresh_token: otra.refresco } })
    if (r.estado !== 200) throw new ErrorSesion('Hay que entrar de nuevo')
    const nueva = aSesion(r.datos)
    guardarSesion(nueva)
    return nueva.acceso
  })
}

async function conSesion(metodo: string, ruta: string, op: { cuerpo?: unknown; cab?: Record<string, string>; espera?: number } = {}): Promise<any> {
  const t = await token()
  let r = await crudo(metodo, ruta, { ...op, token: t })
  if (r.estado === 401) r = await crudo(metodo, ruta, { ...op, token: await token(t) })
  if (r.estado === 401 || r.datos?.code === '42501' || (r.estado === 403 && !ruta.startsWith('/auth'))) throw new ErrorSesion('Hay que entrar de nuevo')
  if (r.estado >= 400) throw new ErrorDatos(r.datos?.message ?? r.datos?.msg ?? 'La base rechazó el cambio', r.datos?.code ?? r.datos?.error_code ?? '')
  return r.datos
}

export const rpc = <T = unknown>(fn: string, args: object = {}, espera?: number): Promise<T> =>
  conSesion('POST', `/rest/v1/rpc/${fn}`, { cuerpo: args, espera })
export const leer = <T>(consulta: string, cab?: Record<string, string>): Promise<T[]> => conSesion('GET', `/rest/v1/${consulta}`, { cab })

/** Lee una tabla entera. Supabase corta en 1.000 filas por pedido, así que va de a tandas. */
export async function leerTodo<T>(consulta: string, orden: string): Promise<T[]> {
  const filas: T[] = []
  for (;;) {
    const tanda = await leer<T>(`${consulta}${consulta.includes('?') ? '&' : '?'}order=${orden}&limit=1000&offset=${filas.length}`)
    filas.push(...tanda)
    if (tanda.length < 1000) return filas
  }
}

export const subirFoto = (ruta: string, datos: Blob) =>
  conSesion('POST', `/storage/v1/object/catalogo/${ruta}`, { cuerpo: datos, cab: { 'x-upsert': 'true', 'cache-control': 'max-age=31536000' }, espera: 60000 })

// --- Ingreso ---
export type Ingreso = { listo: true } | { listo: false; factor: string; terminar: (codigo: string) => Promise<void> }

export async function entrar(correo: string, clave: string): Promise<Ingreso> {
  const r = await crudo('POST', '/auth/v1/token?grant_type=password', { cuerpo: { email: correo.trim(), password: clave } })
  if (r.estado !== 200) throw new ErrorDatos('El correo o la contraseña no coinciden')
  const s = aSesion(r.datos)
  const factor = (r.datos.user?.factors ?? []).find((f: any) => f.status === 'verified')
  if (factor) return { listo: false, factor: factor.id, terminar: (codigo) => verificar(factor.id, codigo, s.acceso) }
  await confirmarAdmin(s)
  return { listo: true }
}

async function confirmarAdmin(s: Sesion) {
  const r = await crudo('POST', '/rest/v1/rpc/soy_admin', { token: s.acceso, cuerpo: {} })
  if (r.datos !== true) {
    await crudo('POST', '/auth/v1/logout?scope=local', { token: s.acceso }).catch(() => {})
    throw new ErrorDatos('Esa cuenta no tiene permiso para entrar al sistema')
  }
  guardarSesion(s)
}

async function verificar(factor: string, codigo: string, acceso: string) {
  const d = await crudo('POST', `/auth/v1/factors/${factor}/challenge`, { token: acceso, cuerpo: {} })
  if (d.estado !== 200) throw new ErrorDatos('No se pudo pedir el código. Probá de nuevo')
  const r = await crudo('POST', `/auth/v1/factors/${factor}/verify`, { token: acceso, cuerpo: { challenge_id: d.datos.id, code: codigo.replace(/\D/g, '') } })
  if (r.estado !== 200) throw new ErrorDatos('El código no es correcto')
  await confirmarAdmin(aSesion(r.datos))
}

export type Factor = { id: string; status: string }
export const factores = async (): Promise<Factor[]> => (await conSesion('GET', '/auth/v1/user')).factors ?? []
export const empezarDosPasos = async (): Promise<{ id: string; qr: string; secreto: string }> => {
  for (const f of await factores()) if (f.status !== 'verified') await conSesion('DELETE', `/auth/v1/factors/${f.id}`)
  const d = await conSesion('POST', '/auth/v1/factors', { cuerpo: { factor_type: 'totp', friendly_name: `Mundo Lana ${Date.now()}` } })
  const qr: string = d.totp.qr_code
  return { id: d.id, secreto: d.totp.secret, qr: qr.startsWith('data:') ? qr : 'data:image/svg+xml;utf8,' + encodeURIComponent(qr) }
}
export const terminarDosPasos = async (id: string, codigo: string) => verificar(id, codigo, await token())
export const quitarDosPasos = (id: string) => conSesion('DELETE', `/auth/v1/factors/${id}`)

export async function salir() {
  const s = sesion()
  if (s) await token().then((t) => crudo('POST', '/auth/v1/logout?scope=local', { token: t, espera: 5000 })).catch(() => {})
  guardarSesion(null)
}
