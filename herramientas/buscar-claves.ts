// Busca claves y datos reales en todo lo que podría subirse al repositorio.
// Corre antes de cada commit (ver .githooks/pre-commit). No muestra lo que encuentra, solo dónde.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const PERMITIDOS = ['5493541583422'] // el WhatsApp del negocio, que es público
const REGLAS: [string, RegExp][] = [
  ['clave secreta de Supabase', /sb_secret_[\w-]{10,}/g],
  ['permiso de sesión o clave JWT', /eyJ[\w-]{10,}\.eyJ[\w-]{10,}/g],
  ['clave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['clave de GitHub', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,})/g],
  ['clave de Anthropic u otra API', /\bsk-[\w-]{20,}/g],
  ['clave de Google', /\bAIza[\w-]{30,}/g],
  ['contraseña de una base', /postgres(ql)?:\/\/[^\s:]+:(?!solo-local)[^\s@$]+@(?!127\.0\.0\.1)/g],
  ['correo real', /[\w.+-]+@(?!ejemplo\.com|anthropic\.com)[\w-]+\.(com|net|org|ar)\b/g],
  ['teléfono', /\b(549?\d{10}|0?3541[ -]?\d{6})\b/g],
]
const PROHIBIDOS = /(\.(xlsx?|csv|sqlite|dump|bak)|(^|\/)\.env(\.(?!example$).*)?|copia-mundo-lana.*)$/i

const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1e8 })
const archivos = [...new Set(git('ls-files', '-co', '--exclude-standard', '-z').split('\0'))].filter((f) => f && existsSync(f))
const hallados: string[] = []
for (const f of archivos) {
  if (PROHIBIDOS.test(f)) { hallados.push(`${f}: este tipo de archivo no se sube`); continue }
  const datos = readFileSync(f)
  if (datos.includes(0)) continue // imágenes y fuentes
  datos.toString('utf8').split('\n').forEach((linea, i) => {
    for (const [que, r] of REGLAS) for (const m of linea.matchAll(r)) if (!PERMITIDOS.includes(m[0])) hallados.push(`${f}:${i + 1}: ${que}`)
  })
}
if (hallados.length) {
  console.log(`NO SUBIR. Encontré ${hallados.length} cosas:\n- ${hallados.join('\n- ')}`)
  process.exit(1)
}
console.log(`Sin claves ni datos reales en ${archivos.length} archivos.`)
