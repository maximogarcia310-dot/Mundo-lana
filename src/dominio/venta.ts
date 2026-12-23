import type { Medio, Pago, Presentacion, Producto, Renglon, Venta } from './tipos.ts'
import { ahoraLocal } from './fechas.ts'

export const importe = (cantidad: number, gramos: number, precioKilo: number) =>
  Math.round((cantidad * gramos * precioKilo) / 1000)

/** Por unidad, el precio es de cada una y los gramos no cuentan. */
const importeDe = (r: Pick<Renglon, 'tipo' | 'gramos' | 'precio_kilo'>, cantidad: number) =>
  r.tipo === 'unidad' ? cantidad * r.precio_kilo : importe(cantidad, r.gramos, r.precio_kilo)

export const suma = <T>(lista: T[], f: (x: T) => number) => lista.reduce((s, x) => s + f(x), 0)

export function renglon(p: Producto, pres: Presentacion, color: string): Renglon {
  const gramos = pres.gramos ?? 0
  const base = { tipo: pres.tipo, gramos, precio_kilo: pres.precio_kilo }
  return {
    ...base, producto_id: p.id, producto_nombre: p.nombre, color,
    cantidad: 1, importe: importeDe(base, 1), sin_descuento: p.sin_descuento ?? false,
  }
}

export const conCantidad = (r: Renglon, cantidad: number): Renglon => {
  const c = Math.min(10000, Math.max(1, cantidad))
  return { ...r, cantidad: c, importe: importeDe(r, c) }
}
export const conGramos = (r: Renglon, gramos: number): Renglon =>
  ({ ...r, gramos, importe: importe(1, gramos, r.precio_kilo) })

/** Suma un renglón. Si ya estaba el mismo hilado, presentación y color, sube la cantidad. */
export function agregar(lista: Renglon[], nuevo: Renglon): Renglon[] {
  const i = lista.findIndex((r) => nuevo.tipo !== 'peso' && r.producto_id === nuevo.producto_id &&
    r.tipo === nuevo.tipo && r.color === nuevo.color && r.precio_kilo === nuevo.precio_kilo && r.gramos === nuevo.gramos)
  return i < 0 ? [nuevo, ...lista] : lista.map((r, j) => (j === i ? conCantidad(r, r.cantidad + 1) : r))
}

export const total = (renglones: Renglon[]) => suma(renglones, (r) => r.importe)

export const DESCUENTO = 10
const CON_DESCUENTO: Medio[] = ['efectivo', 'transferencia']

/**
 * Cuánto se descuenta: 10% solo si TODO se paga en efectivo o transferencia.
 * Lo que queda para cobrar se redondea a los $100 más cercanos.
 */
export function descuento(renglones: Renglon[], medios: Medio[], sacado = false): number {
  if (sacado || !medios.length || medios.some((m) => !CON_DESCUENTO.includes(m))) return 0
  const t = total(renglones)
  const alcanza = suma(renglones.filter((r) => !r.sin_descuento), (r) => r.importe)
  if (!alcanza) return 0
  const exacto = t - (alcanza * DESCUENTO) / 100
  const redondo = Math.round(exacto / 100) * 100
  // En ventas muy chicas, redondear a $100 podría cobrar de más o no cobrar nada.
  return t - (redondo > 0 && redondo <= t ? redondo : Math.round(exacto))
}

/** Lo que falta para completar el pago. Negativo si sobra. */
export const falta = (totalVenta: number, partes: Partial<Record<Medio, number>>) =>
  totalVenta - suma(Object.values(partes), (x) => x ?? 0)

export const aPagos = (partes: Partial<Record<Medio, number>>): Pago[] =>
  (Object.entries(partes) as [Medio, number][]).filter(([, m]) => m > 0).map(([medio, monto]) => ({ medio, monto }))

export function sePuedeGuardar(renglones: Renglon[], pagos: Pago[], sacado = false) {
  const t = total(renglones) - descuento(renglones, pagos.map((p) => p.medio), sacado)
  return renglones.length > 0 && t > 0 && renglones.every((r) => r.importe > 0) && suma(pagos, (p) => p.monto) === t
}

export function armarVenta(id: string, renglones: Renglon[], pagos: Pago[], sacado = false, cuando = new Date()): Venta {
  if (!sePuedeGuardar(renglones, pagos, sacado)) throw new Error('La venta no está completa')
  const { fecha, turno } = ahoraLocal(cuando)
  const d = descuento(renglones, pagos.map((p) => p.medio), sacado)
  return { id, fecha_hora: cuando.toISOString(), fecha, turno, total: total(renglones) - d, descuento: d, origen: 'sistema', renglones, pagos }
}

export function describir(r: Renglon) {
  const que = r.producto_nombre + (r.color ? ' ' + r.color.toLowerCase() : '')
  if (r.tipo === 'unidad') return `${que}, ${r.cantidad} ${r.cantidad > 1 ? 'unidades' : 'unidad'}`
  return `${que}, ${r.tipo === 'peso' ? `${r.gramos} g` : `${r.cantidad} ${r.tipo}${r.cantidad > 1 ? 's' : ''}`}`
}
