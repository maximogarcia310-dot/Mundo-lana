// Arma un .xlsx en memoria con ventas INVENTADAS. No se guarda en el repositorio.
import { strToU8, zipSync } from 'fflate'

type Celda = string | number | null
export const TITULOS = ['Fecha', 'Turno', 'Efectivo', 'Transferencia', 'QR', 'Débito', 'Crédito', 'Total', 'Notas']
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

export function armarExcel(filas: Celda[][], hoja = 'Ventas'): Uint8Array {
  const textos: string[] = []
  const xml = filas.map((f, i) => `<row r="${i + 1}">${f.map((c, j) => {
    const r = `r="${String.fromCharCode(65 + j)}${i + 1}"`
    if (c === null) return `<c ${r} s="1"/>`
    if (typeof c === 'number') return `<c ${r}><v>${c}</v></c>`
    return `<c ${r} t="s"><v>${textos.push(c) - 1}</v></c>`
  }).join('')}</row>`).join('')
  const n = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
  return zipSync({
    'xl/workbook.xml': strToU8(`<workbook ${n}><sheets><sheet name="Resumen" sheetId="1" r:id="rId1"/><sheet name="${esc(hoja)}" sheetId="2" r:id="rId2"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet ${n}><sheetData/></worksheet>`),
    'xl/worksheets/sheet2.xml': strToU8(`<worksheet ${n}><sheetData>${xml}</sheetData></worksheet>`),
    'xl/sharedStrings.xml': strToU8(`<sst ${n}>${textos.map((t) => `<si><t>${esc(t)}</t></si>`).join('')}</sst>`),
  })
}

export function historialInventado(cantidad: number) {
  const filas: Celda[][] = []
  let total = 0
  for (let i = 0; i < cantidad; i++) {
    const monto = 1000 + ((i * 7919) % 40) * 500
    const fila: Celda[] = [46000 + Math.floor(i / 6), ['Mañana', 'Tarde', 'Sin anotar'][i % 3]!, null, null, null, null, null, monto, 'nota']
    if (i % 10 === 0) { fila[2] = 500; fila[4] = monto - 500 } else fila[2 + (i % 5)] = monto
    total += monto
    filas.push(fila)
  }
  return { filas, total }
}
