import { describe, expect, it } from 'vitest'
import { leerHistorial } from '../src/datos/excel.ts'
import { armarExcel, historialInventado, TITULOS } from './excel_de_prueba.ts'

describe('historial del Excel', () => {
  it('lee 1.547 ventas y el total', async () => {
    const { filas, total } = historialInventado(1547)
    const h = await leerHistorial(armarExcel([TITULOS, ...filas]))
    expect(h.filas.length).toBe(1547)
    expect(h.total).toBe(total)
    expect([h.problemas, h.descuadres]).toEqual([[], []])
  })
  it('entiende fechas, turnos y montos escritos de varias formas', async () => {
    const h = await leerHistorial(armarExcel([['Historial'], [], TITULOS,
      [46013, 'Mañana', 1000, null, null, null, null, 1000],
      ['22/12/2025', 'TARDE', '1.500', '$ 500', null, null, null, 2000],
      ['3/1/26', 'Sin anotar', null, null, 700, null, null, null],
    ]))
    expect(h.filas).toEqual([
      { fecha: '2025-12-22', turno: 'mañana', total: 1000, pagos: { efectivo: 1000 } },
      { fecha: '2025-12-22', turno: 'tarde', total: 2000, pagos: { efectivo: 1500, transferencia: 500 } },
      { fecha: '2026-01-03', turno: 'sin_anotar', total: 700, pagos: { qr: 700 } },
    ])
  })
  it('avisa lo que no puede leer y lo que no suma', async () => {
    const h = await leerHistorial(armarExcel([TITULOS,
      [46013, 'Tarde', 1000, null, null, null, null, 1500],
      [46013, 'Tarde', 'mil', null, null, null, null, 1000],
      ['31/2/2026', 'Tarde', 5, null, null, null, null, 5],
      [null, 'TOTAL', 1000, null, null, null, null, 1500],
    ]))
    expect(h.filas.length).toBe(1)
    expect(h.descuadres).toEqual(['Fila 2'])
    expect(h.problemas.map((p) => p.slice(0, 6))).toEqual(['Fila 3', 'Fila 4', 'Fila 5'])
  })
  it('explica qué falta', async () => {
    await expect(leerHistorial(new Uint8Array([1, 2, 3]))).rejects.toThrow('no es un Excel')
    await expect(leerHistorial(armarExcel([TITULOS], 'Otra'))).rejects.toThrow('No encuentro la hoja')
    await expect(leerHistorial(armarExcel([['Fecha', 'Total']]))).rejects.toThrow('Faltan estas columnas')
  })
})
