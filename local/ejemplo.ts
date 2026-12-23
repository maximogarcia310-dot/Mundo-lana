// Datos INVENTADOS para probar. Los precios no son los del negocio.
import { randomUUID } from 'node:crypto'
import type { Local } from './base.ts'

const HEX: Record<string, string> = { Rojo: '#C4283B', Azul: '#2F5DA8', Verde: '#5F8A5B', Crudo: '#E8DCC3', Lila: '#B79AD6', Mostaza: '#D49A2A', Rosa: '#E3A0B4', Gris: '#9A9AA3', Negro: '#2B2B30', Natural: '#CDB48A' }

type Pres = [tipo: 'ovillo' | 'madeja' | 'peso' | 'unidad', gramos: number | null, precio: number]
const HILADOS: [nombre: string, pres: Pres[], colores: string[]][] = [
  ['Hilo de algodón', [['ovillo', 100, 52000], ['madeja', 150, 40000]], ['Crudo', 'Lila', 'Mostaza', 'Verde', 'Azul', 'Rosa']],
  ['Neviland', [['ovillo', 100, 60000]], ['Rojo', 'Azul', 'Verde', 'Crudo', 'Gris']],
  ['Cashmere de bebé', [['ovillo', 50, 90000]], ['Rosa', 'Crudo', 'Lila', 'Gris']],
  ['Piuma', [['madeja', 100, 60000]], ['Rojo', 'Mostaza', 'Gris', 'Negro']],
  ['Artesanía', [['ovillo', 25, 80000]], ['Rojo', 'Azul', 'Verde', 'Negro', 'Mostaza']],
  ['Cordones', [['peso', null, 30000]], ['Crudo', 'Negro', 'Mostaza']],
  ['Estopa', [['peso', null, 20000]], ['Natural']],
  ['Totora', [['peso', null, 18000]], ['Natural']],
  ['Agujas de ejemplo', [['unidad', null, 1500]], []],
]

export const producto = (nombre: string, pres: Pres[], colores: string[]) => ({
  id: randomUUID(), nombre, descripcion: 'Producto de ejemplo', foto: null, novedad: false,
  actualizado_en: new Date().toISOString(),
  presentaciones: pres.map(([tipo, gramos, precio_kilo]) => ({ tipo, gramos, precio_kilo })),
  colores: colores.map((c, orden) => ({ id: randomUUID(), nombre: c, hex: HEX[c] ?? '#888888', foto: null, orden })),
})

/** Productos de ejemplo. Con `muchos`, llega a 45 como en el negocio. */
export const productos = (muchos = false) => [
  ...HILADOS.map((h) => producto(...h)),
  ...(muchos ? Array.from({ length: 36 }, (_, i) =>
    producto(`Hilado de ejemplo ${i + 1}`, [['ovillo', 100, 30000 + i * 1000]], ['Rojo', 'Azul', 'Verde'])) : []),
]

/** Llama a una función de la base como si fuera ese administrador. */
export async function comoAdmin(l: Local, uid: string, sql: string, valores: unknown[]) {
  const sesion = await l.abrirSesion(uid, 'datos de ejemplo')
  const c = await l.db.connect()
  try {
    await c.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: uid, session_id: sesion, aal: 'aal2' })])
    return await c.query(sql, valores)
  } finally {
    await c.query("select set_config('request.jwt.claims', '', false)")
    await c.query('delete from auth.sessions where id = $1', [sesion])
    c.release()
  }
}

/** Deja al menos una fila en cada tabla, para que las pruebas de intruso tengan qué robar. */
export async function llenarTodo(l: Local, uid: string) {
  const [p] = productos()
  await comoAdmin(l, uid, 'select guardar_producto($1)', [p])
  const venta = randomUUID()
  await comoAdmin(l, uid, 'select guardar_venta($1)', [{
    id: venta, fecha_hora: new Date().toISOString(), total: 6000,
    renglones: [{ producto_id: p!.id, producto_nombre: p!.nombre, tipo: 'madeja', color: 'Crudo', cantidad: 1, gramos: 150, precio_kilo: 40000, importe: 6000 }],
    pagos: [{ medio: 'efectivo', monto: 6000 }],
  }])
  const salida = randomUUID()
  await comoAdmin(l, uid, 'select guardar_salida($1)', [{ id: salida, fecha: '2026-01-02', tipo: 'epec', monto: 1000, medio: 'efectivo' }])
  await comoAdmin(l, uid, 'select registrar_copia()', [])
  await comoAdmin(l, uid, 'select importar_historial($1, $2)', ['ejemplo', JSON.stringify([{ fecha: '2026-01-02', turno: 'tarde', total: 500, pagos: { qr: 500 } }])])
  const [taller, alumna] = [randomUUID(), randomUUID()]
  await l.db.query("insert into reservas (id, nombre, detalle, fecha, vence) values (gen_random_uuid(), 'Clienta Ejemplo', 'x', '2026-01-01', '2026-01-16')")
  await l.db.query("insert into encargos (id, nombre, detalle, fecha) values (gen_random_uuid(), 'Clienta Ejemplo', 'x', '2026-01-01')")
  await l.db.query("insert into talleres (id, nombre) values ($1, 'Taller de ejemplo')", [taller])
  await l.db.query("insert into alumnas (id, taller_id, nombre, telefono, forma_pago) values ($1, $2, 'Alumna Ejemplo', '000', 'mes')", [alumna, taller])
  await l.db.query("insert into taller_pagos values (gen_random_uuid(), $1, '2026-01-01', 5, 100, true)", [alumna])
  await l.db.query("insert into asistencias values (gen_random_uuid(), $1, '2026-01-01', true)", [alumna])
  await l.db.query("insert into stock_colores select id, 'ovillo', 3 from colores limit 1")
  return { producto: p!, venta, salida }
}
