import type { Medio, Pago, Presentacion, Producto, Renglon, Venta } from './tipos.ts'
import { ahoraLocal } from './fechas.ts'

export const importe = (cantidad: number, gramos: number, precioKilo: number) =>
  Math.round((cantidad * gramos * precioKilo) / 1000)

export const suma = <T>(lista: T[], f: (x: T) => number) => lista.reduce((s, x) => s + f(x), 0)

export function renglon(p: Producto, pres: Presentacion, color: string): Renglon {
  const gramos = pres.gramos ?? 0
  return {
    producto_id: p.id, producto_nombre: p.nombre, tipo: pres.tipo, color,
    cantidad: 1, gramos, precio_kilo: pres.precio_kilo, importe: importe(1, gramos, pres.precio_kilo),
  }
}

export const conCantidad = (r: Renglon, cantidad: number): Renglon => {
  const c = Math.min(10000, Math.max(1, cantidad))
  return { ...r, cantidad: c, importe: importe(c, r.gramos, r.precio_kilo) }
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

/** Lo que falta para completar el pago. Negativo si sobra. */
export const falta = (totalVenta: number, partes: Partial<Record<Medio, number>>) =>
  totalVenta - suma(Object.values(partes), (x) => x ?? 0)

export const aPagos = (partes: Partial<Record<Medio, number>>): Pago[] =>
  (Object.entries(partes) as [Medio, number][]).filter(([, m]) => m > 0).map(([medio, monto]) => ({ medio, monto }))

export function sePuedeGuardar(renglones: Renglon[], pagos: Pago[]) {
  const t = total(renglones)
  return renglones.length > 0 && t > 0 && renglones.every((r) => r.importe > 0) && suma(pagos, (p) => p.monto) === t
}

export function armarVenta(id: string, renglones: Renglon[], pagos: Pago[], cuando = new Date()): Venta {
  if (!sePuedeGuardar(renglones, pagos)) throw new Error('La venta no está completa')
  const { fecha, turno } = ahoraLocal(cuando)
  return { id, fecha_hora: cuando.toISOString(), fecha, turno, total: total(renglones), origen: 'sistema', renglones, pagos }
}

export function describir(r: Renglon) {
  const que = r.producto_nombre + (r.color ? ' ' + r.color.toLowerCase() : '')
  return `${que}, ${r.tipo === 'peso' ? `${r.gramos} g` : `${r.cantidad} ${r.tipo}${r.cantidad > 1 ? 's' : ''}`}`
}
