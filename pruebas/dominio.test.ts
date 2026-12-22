import { describe, expect, it } from 'vitest'
import { ahoraLocal, diasEntre, largo, sumarDias } from '../src/dominio/fechas.ts'
import { estaVencida, vence } from '../src/dominio/reservas.ts'
import { clasesQueDebe, clasesQueQuedan } from '../src/dominio/talleres.ts'
import { buscar, numero, plata } from '../src/dominio/texto.ts'
import type { Producto } from '../src/dominio/tipos.ts'
import { agregar, aPagos, armarVenta, conCantidad, conGramos, falta, importe, renglon, sePuedeGuardar, total } from '../src/dominio/venta.ts'

const p: Producto = {
  id: 'a', nombre: 'Hilo de algodón', descripcion: '', foto: null, novedad: false, actualizado_en: '', colores: [],
  presentaciones: [{ tipo: 'ovillo', gramos: 100, precio_kilo: 52000 }, { tipo: 'madeja', gramos: 150, precio_kilo: 40000 }, { tipo: 'peso', gramos: null, precio_kilo: 20000 }],
}
const [ovillo, madeja, peso] = p.presentaciones as [any, any, any]

describe('precio', () => {
  it('1 madeja de 150 g a $40.000 el kilo son $6.000', () => expect(importe(1, 150, 40000)).toBe(6000))
  it('redondea a pesos enteros', () => {
    expect(importe(1, 25, 33333)).toBe(833)
    expect(importe(1, 1, 500)).toBe(1)
  })
  it('por peso usa los gramos escritos', () => expect(conGramos(renglon(p, peso, 'Natural'), 350).importe).toBe(7000))
  it('ovillo y madeja tienen cada uno su precio', () => {
    expect(renglon(p, ovillo, 'Lila').importe).toBe(5200)
    expect(renglon(p, madeja, 'Lila').importe).toBe(6000)
  })
})

describe('venta', () => {
  it('tocar dos veces lo mismo suma la cantidad; otro color es otro renglón', () => {
    let l = agregar([], renglon(p, ovillo, 'Lila'))
    l = agregar(l, renglon(p, ovillo, 'Lila'))
    l = agregar(l, renglon(p, ovillo, 'Rojo'))
    expect(l.map((r) => [r.color, r.cantidad, r.importe])).toEqual([['Rojo', 1, 5200], ['Lila', 2, 10400]])
    expect(total(l)).toBe(15600)
  })
  it('la cantidad no baja de uno', () => expect(conCantidad(renglon(p, ovillo, ''), 0).cantidad).toBe(1))
  it('el renglón guarda el precio del momento', () => {
    const mio = structuredClone(p)
    const r = renglon(mio, mio.presentaciones[0]!, 'Lila')
    mio.presentaciones[0]!.precio_kilo = 1
    mio.nombre = 'Otro'
    expect([r.precio_kilo, r.producto_nombre]).toEqual([52000, 'Hilo de algodón'])
  })
})

describe('pago dividido', () => {
  const l = [renglon(p, madeja, 'Lila')]
  it('solo se guarda si los pagos suman el total', () => {
    expect(sePuedeGuardar(l, aPagos({ efectivo: 4000, qr: 2000 }))).toBe(true)
    expect(sePuedeGuardar(l, aPagos({ efectivo: 4000, qr: 1999 }))).toBe(false)
    expect(sePuedeGuardar(l, aPagos({ efectivo: 4000, qr: 2001 }))).toBe(false)
    expect(sePuedeGuardar([], [])).toBe(false)
  })
  it('dice cuánto falta o sobra', () => {
    expect(falta(6000, { efectivo: 4000 })).toBe(2000)
    expect(falta(6000, { efectivo: 7000 })).toBe(-1000)
  })
  it('no guarda un renglón por peso sin gramos', () =>
    expect(sePuedeGuardar([...l, renglon(p, peso, '')], [{ medio: 'qr', monto: 6000 }])).toBe(false))
  it('no arma una venta incompleta', () => expect(() => armarVenta('x', l, [])).toThrow())
})

describe('turno, en hora de Córdoba', () => {
  it('antes de las 14 es mañana', () => {
    expect(ahoraLocal(new Date('2026-12-22T16:59:59Z'))).toEqual({ fecha: '2026-12-22', hora: '13:59', turno: 'mañana' })
    expect(ahoraLocal(new Date('2026-12-22T17:00:00Z')).turno).toBe('tarde')
  })
  it('después de las 21 sigue siendo el mismo día', () => expect(ahoraLocal(new Date('2026-12-23T02:30:00Z')).fecha).toBe('2026-12-22'))
})

describe('fechas', () => {
  it('suma y cuenta días', () => {
    expect(sumarDias('2026-12-22', 15)).toBe('2027-01-06')
    expect(diasEntre('2026-12-22', '2027-01-06')).toBe(15)
    expect(largo('2026-12-22')).toBe('Martes 22 de diciembre')
  })
})

describe('vencimiento de reservas', () => {
  it('vence a los 15 días y avisa recién después', () => {
    expect(vence('2026-12-22')).toBe('2027-01-06')
    expect(estaVencida('2026-12-22', '2027-01-05')).toBe(false)
    expect(estaVencida('2026-12-22', '2027-01-06')).toBe(false)
    expect(estaVencida('2026-12-22', '2027-01-07')).toBe(true)
  })
})

describe('clases de taller', () => {
  const v = { vino: true }, f = { vino: false }
  it('si falta, la clase se le guarda', () => {
    expect(clasesQueQuedan([{ clases_compradas: 5 }], [v, f, v])).toBe(3)
    expect(clasesQueQuedan([{ clases_compradas: 5 }, { clases_compradas: 5 }], [v, v, v, v, v, v])).toBe(4)
  })
  it('quien paga por clase suma deuda cada vez que viene', () => {
    expect(clasesQueDebe([], [v, f, v])).toBe(2)
    expect(clasesQueDebe([{ clases_compradas: 2, pagado: true }], [v, v, v])).toBe(1)
    expect(clasesQueDebe([{ clases_compradas: 2, pagado: false }], [v, v])).toBe(2)
  })
})

describe('texto', () => {
  const l = [{ nombre: 'Lana algodón' }, { nombre: 'Algodón fino' }, { nombre: 'Piuma' }]
  it('busca sin acentos ni mayúsculas', () => expect(buscar(l, 'ALGODON').map((x) => x.nombre)).toEqual(['Algodón fino', 'Lana algodón']))
  it('escribe y lee plata', () => {
    expect([plata(1234567), plata(-500), plata(0)]).toEqual(['$1.234.567', '−$500', '$0'])
    expect([numero('$ 12.500'), numero('12.500,50'), numero('abc')]).toEqual([12500, 12500, 0])
  })
})
