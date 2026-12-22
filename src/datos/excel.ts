// Lee el historial de ventas del Excel. Se procesa en el navegador: el archivo no se sube a ningún lado.
import { strFromU8, unzipSync } from 'fflate'
import { normal } from '../dominio/texto.ts'
import type { Medio, Turno } from '../dominio/tipos.ts'

type Celda = string | number | null
export type FilaHistorial = { fecha: string; turno: Turno; total: number; pagos: Partial<Record<Medio, number>> }
export type Historial = {
  filas: FilaHistorial[]; total: number; desde: string; hasta: string; huella: string
  /** Filas con datos que no se pudieron leer: no entran. */
  problemas: string[]
  /** Filas que entran, pero donde los medios de pago no suman el total. */
  descuadres: string[]
}

const entidades: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const texto = (x: string) => x.replace(/&(#x?[\da-f]+|\w+);/gi, (t, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : entidades[e] ?? t)
const atributo = (etiqueta: string, nombre: string) => new RegExp(`(?:^|\\s)${nombre}="([^"]*)"`).exec(etiqueta)?.[1]
const letras = (x: string) => [...x.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?t>/g)].map((m) => texto(m[1]!)).join('')

/** Devuelve las celdas de una hoja de un .xlsx, con su número de fila. */
export function leerHoja(datos: Uint8Array, hoja: string): { n: number; celdas: Celda[] }[] {
  let zip: Record<string, Uint8Array>
  try {
    zip = unzipSync(datos, { filter: (f) => /^xl\/(workbook\.xml|_rels\/|sharedStrings\.xml|worksheets\/)/.test(f.name) && f.originalSize < 60e6 })
  } catch { throw new Error('El archivo no es un Excel .xlsx') }
  const xml = (n: string) => (zip[n] ? strFromU8(zip[n]) : '')
  const libro = xml('xl/workbook.xml')
  if (/date1904="(1|true)"/.test(libro)) throw new Error('El Excel usa fechas de 1904. Guardalo de nuevo desde Excel en Windows')
  const pestanas = [...libro.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)].map((m) => ({ nombre: texto(atributo(m[1]!, 'name') ?? ''), id: atributo(m[1]!, 'r:id') }))
  const elegida = pestanas.find((p) => normal(p.nombre) === normal(hoja))
  if (!elegida) throw new Error(`No encuentro la hoja "${hoja}". El archivo tiene: ${pestanas.map((p) => p.nombre).join(', ')}`)
  const rel = [...xml('xl/_rels/workbook.xml.rels').matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].find((m) => atributo(m[1]!, 'Id') === elegida.id)
  const destino = atributo(rel?.[1] ?? '', 'Target') ?? ''
  const contenido = xml(destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino)
  const compartidos = [...xml('xl/sharedStrings.xml').matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => letras(m[1]!))

  return [...contenido.matchAll(/<(?:\w+:)?row(\s[^>]*[^/])?>([\s\S]*?)<\/(?:\w+:)?row>/g)].map((fila, i) => {
    const celdas: Celda[] = []
    let col = 0
    for (const c of fila[2]!.matchAll(/<(?:\w+:)?c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = /^[A-Z]+/.exec(atributo(c[1]!, 'r') ?? '')?.[0]
      if (ref) col = [...ref].reduce((s, l) => s * 26 + l.charCodeAt(0) - 64, 0) - 1
      const tipo = atributo(c[1]!, 't')
      const v = /<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)</.exec(c[2] ?? '')?.[1]
      celdas[col++] = tipo === 'inlineStr' ? letras(c[2] ?? '') : v === undefined || v === '' ? null
        : tipo === 's' ? compartidos[Number(v)] ?? null : tipo === 'str' || tipo === 'e' || tipo === 'd' ? texto(v) : Number(v)
    }
    return { n: Number(atributo(fila[1] ?? '', 'r')) || i + 1, celdas }
  })
}

function aFecha(c: Celda): string | null {
  if (typeof c === 'number') return c > 36526 && c < 73050 ? new Date(Math.floor(c - 25569) * 864e5).toISOString().slice(0, 10) : null
  const t = (c ?? '').trim()
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/.exec(t)
  const iso = m ? `${m[3]!.length === 2 ? '20' + m[3] : m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}/.exec(t)?.[0]
  if (!iso) return null
  const d = new Date(iso + 'T12:00:00Z')
  return !isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null
}
/** null = no se entiende; 0 = vacío. */
function aMonto(c: Celda): number | null {
  if (c === null || c === undefined) return 0
  if (typeof c === 'number') return Math.round(c)
  const t = c.replace(/[$\s]/g, '')
  if (!t || t === '-') return 0
  const n = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.')
  return /^-?\d+(\.\d+)?$/.test(n) ? Math.round(Number(n)) : null
}
function aTurno(c: Celda): Turno {
  const t = normal(String(c ?? ''))
  return t.startsWith('man') ? 'mañana' : t.startsWith('tar') ? 'tarde' : 'sin_anotar'
}

const MEDIOS: Medio[] = ['efectivo', 'transferencia', 'qr', 'debito', 'credito']

export async function leerHistorial(datos: Uint8Array): Promise<Historial> {
  const hoja = leerHoja(datos, 'Ventas')
  const nombres = (f: { celdas: Celda[] }) => Array.from(f.celdas, (c) => normal(String(c ?? '')))
  const i = hoja.findIndex((f) => { const n = nombres(f); return n.includes('fecha') && n.includes('total') })
  if (i < 0) throw new Error('No encuentro los títulos Fecha y Total en la hoja Ventas')
  const titulos = nombres(hoja[i]!)
  const col = Object.fromEntries(['fecha', 'turno', 'total', ...MEDIOS].map((n) => [n, titulos.indexOf(n)])) as Record<string, number>
  const faltan = MEDIOS.concat('turno' as Medio).filter((m) => col[m]! < 0)
  if (faltan.length) throw new Error(`Faltan estas columnas en la hoja Ventas: ${faltan.join(', ')}`)

  const filas: FilaHistorial[] = [], problemas: string[] = [], descuadres: string[] = []
  for (const { n, celdas } of hoja.slice(i + 1)) {
    const v = (k: string) => celdas[col[k]!] ?? null
    const montos = MEDIOS.map((m) => aMonto(v(m)))
    const escrito = aMonto(v('total'))
    if (v('fecha') === null && montos.every((m) => m === 0) && !escrito) continue
    const fecha = aFecha(v('fecha'))
    if (!fecha) {
      // Los renglones de totales del final no son ventas, pero se muestran para que nada se pierda en silencio.
      problemas.push(`Fila ${n}: no tiene una fecha válida`)
      continue
    }
    if (escrito === null || montos.some((m) => m === null || m < 0)) { problemas.push(`Fila ${n}: hay un monto que no se entiende`); continue }
    const sumado = montos.reduce<number>((s, m) => s + m!, 0)
    const total = escrito || sumado
    if (total <= 0) { problemas.push(`Fila ${n}: no tiene total`); continue }
    if (sumado !== total) descuadres.push(`Fila ${n}`)
    filas.push({ fecha, turno: aTurno(v('turno')), total, pagos: Object.fromEntries(MEDIOS.map((m, j) => [m, montos[j]]).filter((x) => x[1])) })
  }
  if (!filas.length) throw new Error('No encontré ventas en la hoja')
  const fechas = filas.map((f) => f.fecha).sort()
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(filas)))
  return {
    filas, problemas, descuadres, total: filas.reduce((s, f) => s + f.total, 0), desde: fechas[0]!, hasta: fechas.at(-1)!,
    huella: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join(''),
  }
}
