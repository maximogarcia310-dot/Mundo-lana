import { describe, expect, it } from 'vitest'
import { ahoraLocal, diasEntre, largo, sumarDias } from '../src/dominio/fechas.ts'
import { estaVencida, vence } from '../src/dominio/reservas.ts'
import { clasesQueDebe, clasesQueQuedan } from '../src/dominio/talleres.ts'
import { buscar, numero, plata } from '../src/dominio/texto.ts'
import type { Producto } from '../src/dominio/tipos.ts'
import { agregar, aPagos, armarVenta, conCantidad, conGramos, descuento, describir, falta, importe, renglon, sePuedeGuardar, total } from '../src/dominio/venta.ts'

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

describe('venta por unidad', () => {
  const agujas: Producto = { ...p, id: 'b', nombre: 'Agujas', presentaciones: [{ tipo: 'unidad', gramos: null, precio_kilo: 1500 }] }
  const r = renglon(agujas, agujas.presentaciones[0]!, '')
  it('multiplica la cantidad por el precio de cada una', () => {
    expect([r.importe, r.gramos, conCantidad(r, 3).importe]).toEqual([1500, 0, 4500])
    expect(agregar([r], r)).toMatchObject([{ cantidad: 2, importe: 3000 }])
  })
  it('se lee bien', () => expect([describir(r), describir(conCantidad(r, 3))]).toEqual(['Agujas, 1 unidad', 'Agujas, 3 unidades']))
})

describe('10% de descuento', () => {
  const de = (importe: number, sin_descuento = false) => ({ ...renglon(p, madeja, ''), importe, sin_descuento })
  it('solo si todo se paga en efectivo o transferencia', () => {
    const l = [de(10000)]
    expect(descuento(l, ['efectivo'])).toBe(1000)
    expect(descuento(l, ['transferencia'])).toBe(1000)
    expect(descuento(l, ['efectivo', 'transferencia'])).toBe(1000)
    for (const m of ['qr', 'debito', 'credito'] as const) {
      expect(descuento(l, [m])).toBe(0)
      expect(descuento(l, ['efectivo', m])).toBe(0)
    }
    expect(descuento(l, [])).toBe(0)
  })
  it('lo que se cobra se redondea a los $100 más cercanos', () => {
    expect(4850 - descuento([de(4850)], ['efectivo'])).toBe(4400) // 4.365
    expect(4800 - descuento([de(4800)], ['efectivo'])).toBe(4300) // 4.320
    expect(4500 - descuento([de(4500)], ['efectivo'])).toBe(4100) // 4.050
  })
  it('en ventas muy chicas nunca cobra de más ni cero', () => {
    for (let n = 1; n <= 600; n++) {
      const cobra = n - descuento([de(n)], ['efectivo'])
      expect(cobra > 0 && cobra <= n).toBe(true)
    }
  })
  it('los productos sin descuento se cobran enteros', () => {
    expect(descuento([de(10000), de(5000, true)], ['efectivo'])).toBe(1000)
    expect(descuento([de(5050, true)], ['efectivo'])).toBe(0)
  })
  it('se puede sacar en una venta', () => expect(descuento([de(10000)], ['efectivo'], true)).toBe(0))
  it('la venta guarda lo cobrado y el descuento, y los pagos tienen que sumar lo cobrado', () => {
    const l = [de(10000)]
    expect(armarVenta('x', l, aPagos({ efectivo: 4000, transferencia: 5000 }))).toMatchObject({ total: 9000, descuento: 1000 })
    expect(armarVenta('x', l, aPagos({ efectivo: 4000, qr: 6000 }))).toMatchObject({ total: 10000, descuento: 0 })
    expect(armarVenta('x', l, aPagos({ efectivo: 10000 }), true)).toMatchObject({ total: 10000, descuento: 0 })
    expect(sePuedeGuardar(l, aPagos({ efectivo: 10000 }))).toBe(false)
    expect(sePuedeGuardar(l, aPagos({ efectivo: 4000, qr: 5000 }))).toBe(false)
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
