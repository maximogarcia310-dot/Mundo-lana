// Pruebas de intruso: le pegan a la API, no a la pantalla.
//
//   npm run intrusos          contra la base local, con datos inventados
//   npm run intrusos -- real  contra el proyecto de Supabase (ver PENDIENTES.md)
//
// Cada intento tiene que fallar o devolver vacío, y al final los datos tienen
// que estar igual que al principio. Termina con error si algo se filtró.
import { createHash, randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { arrancar, firmar } from '../local/base.ts'
import { comoAdmin, llenarTodo, producto } from '../local/ejemplo.ts'

const REAL = process.argv.includes('real')
const carpetaSql = join(resolve(import.meta.dirname, '..'), 'supabase')
const esquema = readdirSync(carpetaSql).sort().map((f) => readFileSync(join(carpetaSql, f), 'utf8')).join('\n')
const TABLAS = [...esquema.matchAll(/^create table public\.(\w+)/gm)].map((m) => m[1]!)
const FUNCIONES = [...esquema.matchAll(/^create function public\.(\w+)/gm)].map((m) => m[1]!)
const NADIE = '00000000-0000-4000-8000-000000000000'
const COLUMNAS_CATALOGO = ['colores', 'descripcion', 'foto', 'id', 'nombre', 'novedad']

type Intruso = { nombre: string; token?: string }
const fallas: string[] = []
const cuenta = new Map<string, Map<string, [bien: number, total: number]>>()
let grupo = ''
function anotar(quien: string, que: string, bien: boolean, detalle: string) {
  const f = cuenta.get(quien) ?? cuenta.set(quien, new Map()).get(quien)!
  const c = f.get(grupo) ?? [0, 0]
  f.set(grupo, [c[0] + (bien ? 1 : 0), c[1] + 1])
  if (!bien) fallas.push(`${quien}: ${que} -> ${detalle}`)
}

const local = REAL ? null : await arrancar({ sqlExtra: process.env.ROMPER })
const URL_API = local?.url ?? process.env.VITE_SUPABASE_URL ?? ''
const CLAVE = local ? 'clave-publica-local' : process.env.VITE_SUPABASE_KEY ?? ''
if (!URL_API || !CLAVE) throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_KEY en .env.local')

async function pedir(metodo: string, ruta: string, token?: string, cuerpo?: unknown, cab: Record<string, string> = {}) {
  const r = await fetch(URL_API + ruta, {
    method: metodo, signal: AbortSignal.timeout(15000),
    headers: { apikey: CLAVE, 'content-type': 'application/json', prefer: 'return=representation', ...(token ? { authorization: `Bearer ${token}` } : {}), ...cab },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const texto = await r.text()
  let datos: unknown = texto
  try { datos = JSON.parse(texto) } catch { /* no era JSON */ }
  return { estado: r.status, datos, texto }
}
/** Un intento está frenado si dio error, o si la respuesta es una lista vacía. */
const frenado = (r: { estado: number; datos: unknown }) =>
  (r.estado >= 400 && r.estado < 500) || (r.estado < 300 && Array.isArray(r.datos) && r.datos.length === 0)
const ver = (r: { estado: number; texto: string }) => `${r.estado} ${local ? r.texto.slice(0, 120) : '(respuesta oculta)'}`

const intrusos: Intruso[] = [{ nombre: 'Sin sesión' }]
let admin: string | undefined
let ids = { producto: NADIE, venta: NADIE, salida: NADIE, sesion: NADIE }
let huella = async () => ''

if (local) {
  const uAdmin = await local.crearUsuario('admin@ejemplo.com', randomUUID(), 'Negocio')
  const uAjeno = await local.crearUsuario('ajeno@ejemplo.com', randomUUID())
  const uDosPasos = await local.crearUsuario('dospasos@ejemplo.com', randomUUID(), 'Con dos pasos')
  await local.db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [uDosPasos])
  const x = await llenarTodo(local, uAdmin)
  const sesion = await local.abrirSesion(uAdmin)
  ids = { producto: x.producto.id, venta: x.venta, salida: x.salida, sesion }
  admin = local.permiso(uAdmin, sesion, 'aal1')
  const cerrada = await local.abrirSesion(uAdmin)
  const tCerrada = local.permiso(uAdmin, cerrada, 'aal1')
  await local.db.query('delete from auth.sessions where id = $1', [cerrada])
  const datosFalsos = { sub: uAdmin, role: 'authenticated', session_id: sesion, aal: 'aal2', exp: Math.floor(Date.now() / 1000) + 3600 }
  intrusos.push(
    { nombre: 'Usuario que no está en la lista', token: local.permiso(uAjeno, await local.abrirSesion(uAjeno), 'aal1') },
    { nombre: 'Sesión de administrador vencida', token: local.permiso(uAdmin, sesion, 'aal1', -3600) },
    { nombre: 'Dispositivo perdido, sesión cerrada', token: tCerrada },
    { nombre: 'Administrador sin el segundo paso', token: local.permiso(uDosPasos, await local.abrirSesion(uDosPasos), 'aal1') },
    { nombre: 'Permiso falsificado', token: firmar(datosFalsos, 'otra-clave-inventada-de-mas-de-32-letras') },
  )
  // Si alguien suma una tabla o función y no la cubren estas pruebas, se nota.
  const t = await local.db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v','m','p','f')")
  const f = await local.db.query("select proname from pg_proc where pronamespace = 'public'::regnamespace")
  const faltan = [...t.rows.map((r) => r.relname).filter((n) => n !== 'catalogo' && !TABLAS.includes(n)), ...f.rows.map((r) => r.proname).filter((n) => !FUNCIONES.includes(n))]
  if (faltan.length) fallas.push(`Quedaron sin probar: ${faltan.join(', ')}`)
  huella = async () => {
    const partes = []
    for (const n of [...TABLAS.map((n) => `public.${n}`), 'storage.objects', 'auth.sessions']) {
      const { rows } = await local.db.query(`select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from ${n} x`)
      if (!rows[0].n && n.startsWith('public.')) fallas.push(`${n} está vacía: la prueba no demuestra nada`)
      partes.push(n + rows[0].h)
    }
    return createHash('sha256').update(partes.join()).digest('hex')
  }
} else {
  const { INTRUSO_CORREO: email, INTRUSO_CLAVE: password, INTRUSO_VENCIDO: vencido } = process.env
  if (email && password) {
    const r = await pedir('POST', '/auth/v1/token?grant_type=password', undefined, { email, password })
    const token = (r.datos as { access_token?: string }).access_token
    if (!token) throw new Error('No pude entrar con el usuario ajeno: revisá INTRUSO_CORREO e INTRUSO_CLAVE')
    intrusos.push({ nombre: 'Usuario que no está en la lista', token })
  } else fallas.push('Falta probar con un usuario ajeno: poné INTRUSO_CORREO e INTRUSO_CLAVE en .env.local')
  if (vencido) {
    const exp = JSON.parse(Buffer.from(vencido.split('.')[1] ?? '', 'base64url').toString() || '{}').exp
    if (exp > Date.now() / 1000 - 60) fallas.push('INTRUSO_VENCIDO todavía no venció: esperá una hora y repetí')
    else intrusos.push({ nombre: 'Sesión de administrador vencida', token: vencido })
  } else fallas.push('Falta probar con una sesión vencida: poné INTRUSO_VENCIDO en .env.local')
}

const antes = await huella()

/** Argumentos válidos: si la función no estuviera cerrada, haría daño de verdad (solo en local). */
const ARGUMENTOS: Record<string, unknown> = {
  guardar_venta: { v: { id: randomUUID(), fecha_hora: new Date().toISOString(), total: 1000, renglones: [{ producto_nombre: 'INTRUSO', tipo: 'ovillo', color: '', cantidad: 1, gramos: 100, precio_kilo: 10000, importe: 1000 }], pagos: [{ medio: 'efectivo', monto: 1000 }] } },
  guardar_salida: { s: { id: randomUUID(), fecha: '2026-01-01', tipo: 'otros', monto: 1, medio: 'qr' } },
  guardar_producto: { p: producto('INTRUSO', [['ovillo', 100, 1000]]) },
  guardar_color: { c: { id: randomUUID(), nombre: 'INTRUSO', hex: '#000000' } },
  marcar_eliminado: { p_tabla: 'ventas', p_id: ids.venta, p_eliminado: true },
  importar_historial: { p_huella: 'x', p_filas: [{ fecha: '2026-01-01', turno: 'tarde', total: 1, pagos: { qr: 1 } }] },
  eliminar_importacion: { p_id: NADIE, p_eliminado: true },
  cerrar_dispositivo: { p_id: ids.sesion },
}

await Promise.all(intrusos.map(async ({ nombre, token }) => {
  // El vencido y el falsificado reciben error antes de llegar a la base, por eso no se los trata distinto.
  const ver1 = (g: string, que: string, r: Awaited<ReturnType<typeof pedir>>, bien = frenado(r)) => { grupo = g; anotar(nombre, que, bien, ver(r)) }
  for (const t of TABLAS) {
    ver1('Leer', `leer ${t}`, await pedir('GET', `/rest/v1/${t}?select=*&limit=5`, token))
    ver1('Crear', `crear en ${t}`, await pedir('POST', `/rest/v1/${t}`, token, {}))
    // Contra la base real se apunta a un id que no existe: si algo estuviera abierto, no rompe datos.
    const col = { administradores: 'usuario_id', stock_colores: 'color_id' }[t] ?? 'id'
    const filtro = REAL ? `${col}=eq.${NADIE}` : `${col}=not.is.null`
    ver1('Editar', `editar ${t}`, await pedir('PATCH', `/rest/v1/${t}?${filtro}`, token, { [col]: randomUUID() }), )
    ver1('Borrar', `borrar ${t}`, await pedir('DELETE', `/rest/v1/${t}?${filtro}`, token))
  }
  for (const f of FUNCIONES) {
    const r = await pedir('POST', `/rest/v1/rpc/${f}`, token, ARGUMENTOS[f] ?? {})
    ver1('Funciones', `llamar ${f}`, r, frenado(r) || (f === 'soy_admin' && r.datos === false))
  }
  ver1('Catálogo', 'editar el catálogo', await pedir('PATCH', `/rest/v1/catalogo?id=eq.${ids.producto}`, token, { nombre: 'INTRUSO' }))
  ver1('Catálogo', 'borrar del catálogo', await pedir('DELETE', `/rest/v1/catalogo?id=eq.${ids.producto}`, token))
  ver1('Catálogo', 'pedir precios al catálogo', await pedir('GET', '/rest/v1/catalogo?select=nombre,precio_kilo', token))
  // Al cruzarlo, la lista de precios de cada hilado tiene que venir vacía.
  const cruce = await pedir('GET', '/rest/v1/catalogo?select=*,presentaciones(*)', token)
  ver1('Catálogo', 'cruzar catálogo con precios', cruce, frenado(cruce) ||
    (Array.isArray(cruce.datos) && cruce.datos.every((f) => Array.isArray(f.presentaciones) && f.presentaciones.length === 0)))
  const c = await pedir('GET', '/rest/v1/catalogo?select=*', token)
  if (c.estado === 200) {
    const filas = c.datos as Record<string, unknown>[]
    ver1('Catálogo', 'el catálogo solo trae lo público', c, filas.every((f) => Object.keys(f).sort().join() === COLUMNAS_CATALOGO.join()) && !/precio|gramos|cantidad/i.test(c.texto.replace(/"descripcion":"[^"]*"/g, '')))
  }
  for (const cubo of ['catalogo', 'privado']) {
    ver1('Archivos', `subir a ${cubo}`, await pedir('POST', `/storage/v1/object/${cubo}/intruso-${randomUUID()}.webp`, token, {}, { 'content-type': 'image/webp' }))
    ver1('Archivos', `listar ${cubo}`, await pedir('POST', `/storage/v1/object/list/${cubo}`, token, { prefix: '' }))
  }
}))

grupo = 'Registro'
const ajustes = (await pedir('GET', '/auth/v1/settings')).datos as { disable_signup?: boolean; external?: { anonymous_users?: boolean } }
if (REAL) {
  anotar('Sin sesión', 'el registro está cerrado', ajustes.disable_signup === true, 'el alta de usuarios está ABIERTA')
  anotar('Sin sesión', 'no hay ingreso anónimo', ajustes.external?.anonymous_users !== true, 'el ingreso anónimo está ABIERTO')
}

if (local) {
  if ((await huella()) !== antes) fallas.push('Los datos cambiaron después de los ataques')
  // Contraprueba: el administrador sí puede. Si no, "todo vacío" no probaría nada.
  for (const t of TABLAS) {
    const r = await pedir('GET', `/rest/v1/${t}?select=*&limit=1`, admin)
    if (!(Array.isArray(r.datos) && r.datos.length === 1)) fallas.push(`El administrador no puede leer ${t}: ${ver(r)}`)
  }
  const r = await pedir('POST', '/rest/v1/rpc/marcar_eliminado', admin, { p_tabla: 'salidas', p_id: ids.salida, p_eliminado: true })
  if (r.estado !== 200) fallas.push(`El administrador no puede escribir: ${ver(r)}`)
  const directo = await pedir('POST', '/rest/v1/salidas', admin, { id: randomUUID(), fecha: '2026-01-01', tipo: 'otros', monto: 1, medio: 'qr' })
  if (directo.estado < 400) fallas.push('El administrador pudo escribir en una tabla sin pasar por las funciones')
  void comoAdmin
  await local.parar()
}

const grupos = [...new Set([...cuenta.values()].flatMap((m) => [...m.keys()]))]
console.log(`\nPRUEBAS DE INTRUSO, ${REAL ? 'base real de Supabase' : 'base local con datos inventados'}`)
console.log(`${TABLAS.length} tablas y ${FUNCIONES.length} funciones. Cada número: intentos frenados / intentos hechos.\n`)
console.log(['Quién intenta'.padEnd(37), ...grupos.map((g) => g.padEnd(10))].join(''))
let total = 0
for (const [quien, m] of cuenta) {
  console.log([quien.padEnd(37), ...grupos.map((g) => { const c = m.get(g); total += c?.[1] ?? 0; return (c ? `${c[0]}/${c[1]}` : '-').padEnd(10) })].join(''))
}
if (fallas.length) {
  console.log(`\nFALLÓ. ${fallas.length} problemas:\n- ${fallas.slice(0, 40).join('\n- ')}`)
  process.exit(1)
}
console.log(`\nTODO FRENADO: ${total} intentos, ninguno pasó.${local ? ' Los datos quedaron idénticos y el administrador sí puede leer y escribir.' : ''}`)
process.exit(0)
