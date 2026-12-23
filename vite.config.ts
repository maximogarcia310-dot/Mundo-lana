import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const BASE = '/Mundo-lana/'

/** Solo deja que la página hable con su propio sitio y con el proyecto de Supabase. */
const politica = (url: string): Plugin => ({
  name: 'politica-de-seguridad', apply: 'build',
  transformIndexHtml: (html) => ({
    html,
    tags: [{
      tag: 'meta', injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: ["default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", `img-src 'self' data: blob: ${url}`,
          `connect-src 'self' ${url}`, "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'"].join('; '),
      },
    }],
  }),
})

/** Arma el service worker con la lista exacta de archivos, para abrir sin internet. */
const sinInternet = (): Plugin => ({
  name: 'sin-internet', apply: 'build', enforce: 'post',
  generateBundle(_, archivos) {
    // Nada del catálogo público: el sistema no lo usa, y así un cambio ahí no pide actualizar el sistema.
    const sirve = (n: string) => !/latin-ext|italic|\.map$|index\.html$|^compartir\.jpg$|^assets\/catalogo-/.test(n)
    const lista = [...Object.keys(archivos), ...readdirSync('public')].filter(sirve).sort()
    const huella = createHash('sha256')
    for (const [n, a] of Object.entries(archivos)) if (sirve(n) || n === 'sistema/index.html') huella.update(a.type === 'chunk' ? a.code : a.source)
    const plantilla = readFileSync('src/sw.js', 'utf8')
    huella.update(plantilla)
    this.emitFile({
      type: 'asset', fileName: 'sw.js',
      source: plantilla.replace('__VERSION__', huella.digest('hex').slice(0, 12)).replace('__ARCHIVOS__', JSON.stringify(['sistema/', ...lista])),
    })
  },
})

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const url = env.VITE_SUPABASE_URL ?? ''
  const clave = env.VITE_SUPABASE_KEY ?? ''
  // Último freno: la clave secreta nunca puede terminar en la página.
  const rol = clave.split('.')[1] ? Buffer.from(clave.split('.')[1]!, 'base64url').toString() : ''
  if (clave.startsWith('sb_secret_') || rol.includes('service_role')) throw new Error('VITE_SUPABASE_KEY es la clave SECRETA. Poné la clave pública (publishable o anon).')
  if (command === 'build' && !url) console.warn('\nFalta VITE_SUPABASE_URL: la página va a decir que falta conectar la base.\n')
  return {
    base: BASE,
    appType: 'mpa',
    plugins: [politica(url), sinInternet()],
    build: { target: 'es2022', modulePreload: { polyfill: false }, assetsInlineLimit: 0,
      rolldownOptions: { input: { catalogo: 'index.html', sistema: 'sistema/index.html' } } },
    test: { include: ['pruebas/**/*.test.ts'], testTimeout: 20000 },
  } as object
})
