// Supabase de mentira para probar en esta computadora: Postgres y PostgREST
// de verdad (el mismo programa que usa Supabase para su API) y un imitador
// chico del ingreso y de los archivos. Todo vive en una carpeta temporal.
import { spawn, type ChildProcess } from 'node:child_process'
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createTcp } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'

const RAIZ = resolve(import.meta.dirname, '..')
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), 'utf8')

const puertoLibre = () => new Promise<number>((ok) => {
  const s = createTcp().listen(0, '127.0.0.1', () => {
    const { port } = s.address() as { port: number }
    s.close(() => ok(port))
  })
})

function buscarPostgrest(): string {
  const exe = process.platform === 'win32' ? 'postgrest.exe' : 'postgrest'
  const lugares = [process.env.POSTGREST, join(RAIZ, 'herramientas', exe),
    join(homedir(), 'Proyectos', '_herramientas', 'postgrest', exe)]
  const lugar = lugares.find((x) => x && existsSync(x))
  if (!lugar) throw new Error('No encuentro PostgREST. Bajalo de github.com/PostgREST/postgrest/releases y poné su ruta en la variable POSTGREST.')
  return lugar
}

const b64 = (x: string | Buffer) => Buffer.from(x).toString('base64url')
export function firmar(datos: object, secreto: string) {
  const cuerpo = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' + b64(JSON.stringify(datos))
  return cuerpo + '.' + b64(createHmac('sha256', secreto).update(cuerpo).digest())
}
const cifrar = (clave: string) => scryptSync(clave, 'solo-local', 32).toString('hex')

export function codigoTotp(secreto: string, cuando = Date.now()) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...secreto].map((c) => abc.indexOf(c).toString(2).padStart(5, '0')).join('')
  const llave = Buffer.from(bits.match(/.{8}/g)!.map((x) => parseInt(x, 2)))
  const paso = Buffer.alloc(8)
  paso.writeBigUInt64BE(BigInt(Math.floor(cuando / 30000)))
  const h = createHmac('sha1', llave).update(paso).digest()
  return String((h.readUInt32BE(h[19]! & 15) & 0x7fffffff) % 1e6).padStart(6, '0')
}

export type Local = Awaited<ReturnType<typeof arrancar>>

export async function arrancar(op: { puerto?: number; sqlExtra?: string; duracion?: number } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), 'mundolana-'))
  const [pPg, pApi] = [await puertoLibre(), await puertoLibre()]
  const secreto = randomBytes(32).toString('hex')
  const duracion = op.duracion ?? 3600

  // persistent: la carpeta la borra parar(), que reintenta si Windows todavía la tiene tomada.
  const postgres = new EmbeddedPostgres({
    databaseDir: join(carpeta, 'pg'), port: pPg, user: 'postgres', password: 'solo-local', persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {},
  })
  await postgres.initialise()
  await postgres.start()
  const db = new pg.Pool({ host: '127.0.0.1', port: pPg, user: 'postgres', password: 'solo-local', database: 'postgres' })
  db.on('error', () => {})
  await db.query(leer('local/supabase_falso.sql'))
  await db.query(leer('supabase/01_esquema.sql'))
  await db.query(leer('supabase/02_fotos.sql'))
  await db.query(leer('supabase/04_unidad_y_descuento.sql'))
  await db.query(leer('supabase/05_colores_para_todos.sql'))
  if (op.sqlExtra) await db.query(op.sqlExtra)

  const conf = join(carpeta, 'postgrest.conf')
  writeFileSync(conf, [
    `db-uri = "postgres://authenticator:solo-local@127.0.0.1:${pPg}/postgres"`,
    'db-schemas = "public"', 'db-anon-role = "anon"', 'db-max-rows = 1000',
    `jwt-secret = "${secreto}"`, 'server-host = "127.0.0.1"', `server-port = ${pApi}`, 'log-level = "crit"',
  ].join('\n'))
  const plataforma = `${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`
  const libpq = join(RAIZ, 'node_modules', '@embedded-postgres', plataforma, 'native', 'bin')
  const api: ChildProcess = spawn(buscarPostgrest(), [conf], {
    stdio: 'ignore', env: { ...process.env, PATH: libpq + delimiter + process.env.PATH },
  })
  for (let i = 0; ; i++) {
    const r = await fetch(`http://127.0.0.1:${pApi}/catalogo`).catch(() => null)
    if (r?.ok) break
    if (i > 150) throw new Error('PostgREST no arrancó')
    await new Promise((ok) => setTimeout(ok, 100))
  }

  // --- usuarios ---
  const crearUsuario = async (correo: string, clave: string, admin?: string) => {
    const { rows } = await db.query('insert into auth.users (email, clave) values ($1, $2) returning id', [correo, cifrar(clave)])
    if (admin) await db.query('insert into public.administradores values ($1, $2)', [rows[0].id, admin])
    return rows[0].id as string
  }
  const permiso = (uid: string, sesion: string, aal: string, vence = duracion) => {
    const ahora = Math.floor(Date.now() / 1000)
    return firmar({ sub: uid, role: 'authenticated', aud: 'authenticated', session_id: sesion, aal, iat: ahora - 5, exp: ahora + vence }, secreto)
  }
  const respuestaSesion = async (uid: string, sesion: string, aal: string) => {
    const token = randomBytes(12).toString('hex')
    await db.query('insert into auth.refresh_tokens values ($1, $2)', [token, sesion])
    return { access_token: permiso(uid, sesion, aal), refresh_token: token, token_type: 'bearer', expires_in: duracion, user: await usuario(uid) }
  }
  const usuario = async (uid: string) => {
    const u = await db.query('select id, email from auth.users where id = $1', [uid])
    const f = await db.query('select id, friendly_name, factor_type, status from auth.mfa_factors where user_id = $1', [uid])
    return { ...u.rows[0], factors: f.rows }
  }
  const abrirSesion = async (uid: string, navegador = 'prueba') => {
    const { rows } = await db.query('insert into auth.sessions (user_id, user_agent) values ($1, $2) returning id', [uid, navegador])
    return rows[0].id as string
  }

  // --- imitador de /auth/v1 y /storage/v1 ---
  const fotos = new Map<string, { tipo: string; datos: Buffer }>()
  const quien = async (req: IncomingMessage) => {
    const [cuerpo, firma] = [/^Bearer (.+)\.(.+)$/.exec(req.headers.authorization ?? '')?.[1], /\.([^.]+)$/.exec(req.headers.authorization ?? '')?.[1]]
    if (!cuerpo || !firma) return null
    const bien = Buffer.from(b64(createHmac('sha256', secreto).update(cuerpo).digest()))
    const vino = Buffer.from(firma)
    if (bien.length !== vino.length || !timingSafeEqual(bien, vino)) return null
    const d = JSON.parse(Buffer.from(cuerpo.split('.')[1]!, 'base64url').toString())
    if (d.exp < Date.now() / 1000) return null
    const { rowCount } = await db.query('select 1 from auth.sessions where id = $1', [d.session_id])
    return rowCount ? (d as { sub: string; session_id: string; aal: string }) : null
  }

  const auth = async (req: IncomingMessage, url: URL, cuerpo: Buffer): Promise<[number, unknown]> => {
    const ruta = url.pathname.replace('/auth/v1', '')
    const j = cuerpo.length ? JSON.parse(cuerpo.toString()) : {}
    if (ruta === '/settings') return [200, { disable_signup: true, external: { anonymous_users: false, email: true } }]
    if (ruta === '/signup') return [422, { error_code: 'signup_disabled' }]
    if (ruta === '/token' && url.searchParams.get('grant_type') === 'password') {
      const { rows } = await db.query('select id from auth.users where email = $1 and clave = $2', [j.email, cifrar(String(j.password))])
      if (!rows[0]) return [400, { error_code: 'invalid_credentials' }]
      return [200, await respuestaSesion(rows[0].id, await abrirSesion(rows[0].id, req.headers['user-agent']), 'aal1')]
    }
    if (ruta === '/token') {
      const { rows } = await db.query(
        `update auth.refresh_tokens t set usado = true from auth.sessions s
         where t.token = $1 and not t.usado and s.id = t.session_id returning s.id, s.user_id, s.aal`, [j.refresh_token])
      if (!rows[0]) return [400, { error_code: 'refresh_token_not_found' }]
      await db.query("update auth.sessions set refreshed_at = now() at time zone 'UTC' where id = $1", [rows[0].id])
      return [200, await respuestaSesion(rows[0].user_id, rows[0].id, rows[0].aal)]
    }
    const yo = await quien(req)
    if (!yo) return [401, { error_code: 'no_authorization' }]
    if (ruta === '/user') return [200, await usuario(yo.sub)]
    if (ruta === '/logout') {
      await db.query('delete from auth.sessions where id = $1', [yo.session_id])
      return [204, null]
    }
    if (ruta === '/factors' && req.method === 'POST') {
      const secret = [...randomBytes(32)].map((x) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[x & 31]).join('')
      const { rows } = await db.query('insert into auth.mfa_factors (user_id, friendly_name, secret) values ($1, $2, $3) returning id', [yo.sub, j.friendly_name, secret])
      const uri = `otpauth://totp/MundoLana?secret=${secret}`
      return [200, { id: rows[0].id, type: 'totp', totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ddd"/></svg>', secret, uri } }]
    }
    const m = /^\/factors\/([^/]+)(\/challenge|\/verify)?$/.exec(ruta)
    if (m) {
      const { rows } = await db.query('select * from auth.mfa_factors where id = $1 and user_id = $2', [m[1], yo.sub])
      if (!rows[0]) return [404, { error_code: 'mfa_factor_not_found' }]
      if (m[2] === '/challenge') return [200, { id: randomUUID() }]
      if (m[2] === '/verify') {
        if (j.code !== codigoTotp(rows[0].secret)) return [422, { error_code: 'mfa_verification_failed' }]
        await db.query("update auth.mfa_factors set status = 'verified' where id = $1", [m[1]])
        await db.query("update auth.sessions set aal = 'aal2' where id = $1", [yo.session_id])
        return [200, await respuestaSesion(yo.sub, yo.session_id, 'aal2')]
      }
      if (req.method === 'DELETE') {
        if (rows[0].status === 'verified' && yo.aal !== 'aal2') return [422, { error_code: 'insufficient_aal' }]
        await db.query('delete from auth.mfa_factors where id = $1', [m[1]])
        return [200, { id: m[1] }]
      }
    }
    return [404, {}]
  }

  const archivos = async (req: IncomingMessage, res: ServerResponse, url: URL, cuerpo: Buffer): Promise<[number, unknown] | null> => {
    const ruta = decodeURIComponent(url.pathname.replace('/storage/v1/object/', ''))
    if (ruta.startsWith('public/')) {
      const f = fotos.get(ruta.slice(7))
      if (!f || !ruta.startsWith('public/catalogo/')) return [404, {}]
      res.writeHead(200, { 'content-type': f.tipo, 'access-control-allow-origin': '*' }).end(f.datos)
      return null
    }
    const yo = await quien(req)
    if (req.headers.authorization && !yo) return [401, { message: 'jwt' }]
    const listar = ruta.startsWith('list/')
    const [cubo, ...resto] = (listar ? ruta.slice(5) : ruta).split('/')
    const c = await db.connect()
    try { // la decisión la toman las reglas de storage.objects, como en Supabase
      await c.query('begin')
      await c.query(`set local role ${yo ? 'authenticated' : 'anon'}`)
      if (yo) await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(yo)])
      if (listar) {
        const { rows } = await c.query('select name from storage.objects where bucket_id = $1', [cubo])
        return [200, rows]
      }
      const nombre = resto.join('/')
      if (req.method === 'POST' || req.method === 'PUT') {
        await c.query(`insert into storage.objects (bucket_id, name) values ($1, $2)
          ${req.headers['x-upsert'] === 'true' ? 'on conflict (bucket_id, name) do update set name = excluded.name' : ''}`, [cubo, nombre])
        await c.query('commit')
        fotos.set(`${cubo}/${nombre}`, { tipo: req.headers['content-type'] ?? '', datos: cuerpo })
        return [200, { Key: `${cubo}/${nombre}` }]
      }
      if (req.method === 'DELETE') {
        const { rowCount } = await c.query('delete from storage.objects where bucket_id = $1 and name = $2', [cubo, nombre])
        await c.query('commit')
        if (rowCount) fotos.delete(`${cubo}/${nombre}`)
        return rowCount ? [200, {}] : [404, {}]
      }
      const { rowCount } = await c.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [cubo, nombre])
      const f = rowCount ? fotos.get(`${cubo}/${nombre}`) : null
      return f ? [200, { bytes: f.datos.length }] : [404, {}]
    } catch (e) {
      return [403, { message: (e as Error).message }]
    } finally {
      await c.query('rollback').catch(() => {})
      c.release()
    }
  }

  const servidor = createServer(async (req, res) => {
    const partes: Buffer[] = []
    for await (const p of req) partes.push(p as Buffer)
    const cuerpo = Buffer.concat(partes)
    const url = new URL(req.url!, 'http://x')
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return }
      if (url.pathname.startsWith('/rest/v1')) {
        const cab: Record<string, string> = {}
        for (const k of ['authorization', 'content-type', 'accept', 'prefer', 'range', 'range-unit']) if (req.headers[k]) cab[k] = String(req.headers[k])
        const r = await fetch(`http://127.0.0.1:${pApi}${url.pathname.slice(8)}${url.search}`, { method: req.method, headers: cab, body: cuerpo.length ? cuerpo : undefined })
        const texto = await r.text()
        res.writeHead(r.status, { ...cors, 'content-type': r.headers.get('content-type') ?? 'application/json', 'content-range': r.headers.get('content-range') ?? '' })
        res.end(texto)
        return
      }
      const r = url.pathname.startsWith('/auth/v1') ? await auth(req, url, cuerpo)
        : url.pathname.startsWith('/storage/v1/object/') ? await archivos(req, res, url, cuerpo) : [404, {}] as [number, unknown]
      if (r) res.writeHead(r[0], { ...cors, 'content-type': 'application/json' }).end(r[1] === null ? '' : JSON.stringify(r[1]))
    } catch (e) {
      if (!res.headersSent) res.writeHead(500, cors)
      res.end(JSON.stringify({ message: (e as Error).message }))
    }
  })
  await new Promise<void>((ok) => servidor.listen(op.puerto ?? 0, '127.0.0.1', ok))
  const { port } = servidor.address() as { port: number }

  let parado = false
  const parar = async () => {
    if (parado) return
    parado = true
    servidor.closeAllConnections()
    servidor.close()
    const fin = new Promise((ok) => api.once('exit', ok))
    api.kill()
    await fin
    await db.end()
    await postgres.stop()
    try { rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* queda en la carpeta temporal */ }
  }
  return { url: `http://127.0.0.1:${port}`, db, secreto, crearUsuario, abrirSesion, permiso, parar }
}
