// Prueba el guardado local y la subida contra una API de verdad, con cortes de internet.
import 'fake-indexeddb/auto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { arrancar, codigoTotp, type Local } from '../local/base.ts'
import { producto } from '../local/ejemplo.ts'
import * as api from '../src/datos/api.ts'
import { armarCopia, TABLAS_COPIA } from '../src/datos/copia.ts'
import { leerHistorial } from '../src/datos/excel.ts'
import { todo, vaciar } from '../src/datos/local.ts'
import { anotar, bajar, marcarEliminado, subir } from '../src/datos/sincro.ts'
import { hoy } from '../src/dominio/fechas.ts'
import type { Producto, Renglon, Venta } from '../src/dominio/tipos.ts'
import { armarVenta, conCantidad, renglon } from '../src/dominio/venta.ts'
import { armarExcel, historialInventado, TITULOS } from './excel_de_prueba.ts'

let l: Local, uid = ''
const CORREO = 'negocio@ejemplo.com', CLAVE = crypto.randomUUID()
const fetchReal = globalThis.fetch
type Corte = 'nada' | 'antes' | 'despues' | 'portal'
let corte: Corte = 'nada'

const memoria = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v), removeItem: (k: string) => void memoria.delete(k),
} as Storage

beforeAll(async () => {
  l = await arrancar()
  uid = await l.crearUsuario(CORREO, CLAVE, 'Negocio')
  await l.crearUsuario('ajeno@ejemplo.com', CLAVE)
  api.configurar(l.url, 'clave-publica-local')
  globalThis.fetch = (async (...a: Parameters<typeof fetch>) => {
    if (corte === 'antes') throw new TypeError('sin internet')
    if (corte === 'portal') return new Response('<html>Aceptá las condiciones del wifi</html>', { status: 200 })
    const r = await fetchReal(...a)
    if (corte === 'despues') { await r.arrayBuffer(); throw new TypeError('se cortó justo después de guardar') }
    return r
  }) as typeof fetch
}, 60000)
afterAll(async () => { globalThis.fetch = fetchReal; await l?.parar() })
beforeEach(async () => { corte = 'nada'; await vaciar(); await api.entrar(CORREO, CLAVE) })

const r1: Renglon = { producto_id: null, producto_nombre: 'Ejemplo', tipo: 'madeja', color: 'Lila', cantidad: 1, gramos: 150, precio_kilo: 40000, importe: 6000 }
const vender = async () => {
  const v = armarVenta(crypto.randomUUID(), [r1], [{ medio: 'efectivo', monto: 4000 }, { medio: 'qr', monto: 2000 }])
  await anotar('ventas', v, { fn: 'guardar_venta', args: { v }, ids: [v.id] })
  return v
}
const cuantas = async (id: string) => (await l.db.query('select (select count(*)::int from ventas where id = $1) v, (select count(*)::int from venta_renglones where venta_id = $1) r, (select count(*)::int from venta_pagos where venta_id = $1) p', [id])).rows[0]

describe('vender sin internet', () => {
  it('guarda en el dispositivo y al volver sube una sola vez', async () => {
    corte = 'antes'
    const v = await vender()
    expect(await subir()).toBe('sin_red')
    expect((await todo('ventas')).length).toBe(1)
    corte = 'nada'
    expect(await subir()).toBe('ok')
    expect(await subir()).toBe('ok')
    expect(await cuantas(v.id)).toEqual({ v: 1, r: 1, p: 2 })
    expect(await todo('cola')).toEqual([])
  })
  it('si se corta después de guardar, reintentar no duplica', async () => {
    const v = await vender()
    corte = 'despues'
    expect(await subir()).toBe('sin_red')
    expect(await cuantas(v.id)).toEqual({ v: 1, r: 1, p: 2 })
    expect((await todo('cola')).length).toBe(1)
    corte = 'nada'
    expect(await subir()).toBe('ok')
    expect(await cuantas(v.id)).toEqual({ v: 1, r: 1, p: 2 })
  })
  it('una página de wifi que contesta 200 no cuenta como subida', async () => {
    const v = await vender()
    corte = 'portal'
    expect(await subir()).toBe('sin_red')
    expect((await todo('cola')).length).toBe(1)
    corte = 'nada'
    await subir()
    expect((await cuantas(v.id)).v).toBe(1)
  })
  it('dos subidas a la vez no duplican', async () => {
    const v = await vender()
    await Promise.all([subir(), subir(), subir()])
    expect(await cuantas(v.id)).toEqual({ v: 1, r: 1, p: 2 })
  })
  it('bajar no pisa lo que falta subir', async () => {
    const v = await vender()
    expect(await bajar()).toBe('ok')
    expect((await todo('ventas')).some((x) => x.id === v.id)).toBe(true)
    await subir(); await bajar()
    const mia = (await todo('ventas')).find((x) => x.id === v.id)!
    expect([mia.total, mia.renglones.length, mia.pagos.length, mia.turno, mia.fecha]).toEqual([6000, 1, 2, v.turno, v.fecha])
  })
  it('eliminar y deshacer sin internet llega en orden', async () => {
    const v = await vender()
    await marcarEliminado('ventas', v.id, true)
    await subir()
    const estado = async () => (await l.db.query('select eliminado_en is not null e from ventas where id = $1', [v.id])).rows[0].e
    expect(await estado()).toBe(true)
    await marcarEliminado('ventas', v.id, false)
    await subir()
    expect(await estado()).toBe(false)
  })
  it('una venta mal armada queda avisada y no traba a las demás', async () => {
    const mala: Venta = { ...armarVenta(crypto.randomUUID(), [r1], [{ medio: 'qr', monto: 6000 }]), total: 5 }
    await anotar('ventas', mala, { fn: 'guardar_venta', args: { v: mala }, ids: [mala.id] })
    const buena = await vender()
    expect(await subir()).toBe('ok')
    expect((await cuantas(buena.id)).v).toBe(1)
    expect((await cuantas(mala.id)).v).toBe(0)
    expect((await todo('cola')).map((p) => p.error)).toEqual(['Los renglones no suman el total'])
  })
})

describe('la base también controla', () => {
  it('calcula el turno y la fecha, y no acepta pagos que no suman', async () => {
    const id = crypto.randomUUID()
    await api.rpc('guardar_venta', { v: { id, fecha_hora: '2026-12-22T16:59:00Z', total: 6000, renglones: [r1], pagos: [{ medio: 'qr', monto: 6000 }] } })
    expect((await l.db.query("select turno, fecha::text, usuario_id from ventas where id = $1", [id])).rows[0]).toEqual({ turno: 'mañana', fecha: '2026-12-22', usuario_id: uid })
    await expect(api.rpc('guardar_venta', { v: { id: crypto.randomUUID(), fecha_hora: '2026-12-22T16:59:00Z', total: 6000, renglones: [r1], pagos: [{ medio: 'qr', monto: 5999 }] } })).rejects.toThrow('Los pagos no suman')
  })
  it('guarda ventas por unidad y con descuento, y rechaza un descuento que no corresponde', async () => {
    const agujas = { ...producto('Agujas', [['unidad', null, 1500]], true), sin_descuento: true } as Producto
    await api.rpc('guardar_producto', { p: agujas })
    await bajar()
    const bajado = (await todo('productos')).find((x) => x.id === agujas.id)!
    expect([bajado.sin_descuento, bajado.presentaciones]).toEqual([true, [{ tipo: 'unidad', gramos: null, precio_kilo: 1500 }]])
    const l2 = [r1, conCantidad(renglon(bajado, bajado.presentaciones[0]!, ''), 2)]
    const v = armarVenta(crypto.randomUUID(), l2, [{ medio: 'efectivo', monto: 8400 }])
    expect(await api.rpc('guardar_venta', { v })).toBe('guardada')
    expect((await l.db.query('select total, descuento from ventas where id = $1', [v.id])).rows).toEqual([{ total: 8400, descuento: 600 }])
    const mala = (x: object) => api.rpc('guardar_venta', { v: { ...v, id: crypto.randomUUID(), ...x } })
    await expect(mala({ pagos: [{ medio: 'qr', monto: 8400 }] })).rejects.toThrow('El descuento no corresponde')
    await expect(mala({ pagos: [{ medio: 'efectivo', monto: 8000 }, { medio: 'credito', monto: 400 }] })).rejects.toThrow('El descuento no corresponde')
    await expect(mala({ total: 7000, descuento: 2000, pagos: [{ medio: 'efectivo', monto: 7000 }] })).rejects.toThrow('El descuento no corresponde')
    await expect(mala({ total: 9100, descuento: -100, pagos: [{ medio: 'qr', monto: 9100 }] })).rejects.toThrow()
  })
  it('la lista de colores es una sola: vale para todos, y se elimina y se deshace', async () => {
    await api.rpc('guardar_producto', { p: producto('Con color', [['ovillo', 100, 1000]]) })
    await api.rpc('guardar_producto', { p: producto('Sin color', [['unidad', null, 1000]], true) })
    const c = { id: crypto.randomUUID(), nombre: 'Turquesa', hex: '#30C0C0', foto: null }
    await anotar('colores', c, { fn: 'guardar_color', args: { c }, ids: [c.id] })
    await subir(); await bajar()
    expect((await todo('colores')).map((x) => x.nombre)).toContain('Turquesa')
    const catalogo = async () => Object.fromEntries((await l.db.query("select nombre, colores from catalogo where nombre in ('Con color', 'Sin color')")).rows.map((x) => [x.nombre, x.colores.map((y: { nombre: string }) => y.nombre)]))
    expect((await catalogo())['Con color']).toContain('Turquesa')
    expect((await catalogo())['Sin color']).toEqual([])
    await marcarEliminado('colores', c.id, true)
    await subir(); await bajar()
    expect((await todo('colores')).some((x) => x.id === c.id)).toBe(false)
    expect((await catalogo())['Con color']).not.toContain('Turquesa')
    await marcarEliminado('colores', c.id, false)
    await subir()
    expect((await catalogo())['Con color']).toContain('Turquesa')
  })
  it('una venta vieja no cambia si cambia o se elimina el producto', async () => {
    const p = producto('Cambiante', [['madeja', 150, 40000]]) as Producto
    await api.rpc('guardar_producto', { p })
    const v = armarVenta(crypto.randomUUID(), [{ ...r1, producto_id: p.id, producto_nombre: p.nombre }], [{ medio: 'qr', monto: 6000 }])
    await api.rpc('guardar_venta', { v })
    await api.rpc('guardar_producto', { p: { ...p, nombre: 'Otro', actualizado_en: new Date().toISOString(), presentaciones: [{ tipo: 'madeja', gramos: 90, precio_kilo: 9 }] } })
    await api.rpc('marcar_eliminado', { p_tabla: 'productos', p_id: p.id, p_eliminado: true })
    const { rows } = await l.db.query('select producto_nombre n, precio_kilo k, gramos g, importe i from venta_renglones where venta_id = $1', [v.id])
    expect(rows).toEqual([{ n: 'Cambiante', k: 40000, g: 150, i: 6000 }])
  })
  it('entre dos ediciones gana la última, aunque llegue primero', async () => {
    const p = producto('Dos manos', [['ovillo', 100, 1000]]) as Producto
    const t = (ms: number) => new Date(Date.now() - ms).toISOString()
    await api.rpc('guardar_producto', { p: { ...p, actualizado_en: t(9000) } })
    expect(await api.rpc('guardar_producto', { p: { ...p, nombre: 'Nuevo', actualizado_en: t(1000), sin_color: true } })).toBe('guardado')
    expect(await api.rpc('guardar_producto', { p: { ...p, nombre: 'Viejo', actualizado_en: t(5000) } })).toBe('habia_uno_mas_nuevo')
    const { rows } = await l.db.query('select nombre, sin_color from productos where id = $1', [p.id])
    expect(rows).toEqual([{ nombre: 'Nuevo', sin_color: true }])
  })
})

describe('sesión', () => {
  it('no entra quien no está en la lista', async () => {
    api.olvidarSesion()
    await expect(api.entrar('ajeno@ejemplo.com', CLAVE)).rejects.toThrow('no tiene permiso')
    expect(api.sesion()).toBeNull()
    await expect(api.entrar(CORREO, 'mala')).rejects.toThrow('no coinciden')
  })
  it('renueva sola la sesión vencida', async () => {
    const s = api.sesion()!
    localStorage.setItem('ml_sesion', JSON.stringify({ ...s, vence: 0 }))
    expect(await Promise.all([api.rpc('soy_admin'), api.rpc('soy_admin')])).toEqual([true, true])
    expect(api.sesion()!.refresco).not.toBe(s.refresco)
  })
  it('cerrar un dispositivo perdido lo deja afuera en el momento y no pierde sus ventas', async () => {
    const perdido = api.sesion()!
    const v = await vender()
    await api.entrar(CORREO, CLAVE)
    const lista = await api.rpc<{ id: string; es_este: boolean }[]>('dispositivos')
    const id = JSON.parse(Buffer.from(perdido.acceso.split('.')[1]!, 'base64url').toString()).session_id
    expect(lista.some((d) => d.id === id)).toBe(true)
    await api.rpc('cerrar_dispositivo', { p_id: id })
    const este = api.sesion()!
    localStorage.setItem('ml_sesion', JSON.stringify(perdido))
    expect(await subir()).toBe('sin_sesion')
    await vaciar(true)
    expect((await todo('ventas')).map((x) => x.id)).toEqual([v.id])
    localStorage.setItem('ml_sesion', JSON.stringify(este))
    expect(await subir()).toBe('ok')
    expect((await cuantas(v.id)).v).toBe(1)
  })
  it('al salir se borra todo lo guardado', async () => {
    await vender(); await subir(); await bajar()
    await api.salir(); await vaciar()
    expect(api.sesion()).toBeNull()
    for (const t of ['productos', 'ventas', 'salidas', 'cola', 'meta'] as const) expect(await todo(t)).toEqual([])
  })
  it('verificación en dos pasos: sin el código no se lee nada', async () => {
    const correo = 'dospasos@ejemplo.com'
    await l.crearUsuario(correo, CLAVE, 'Dos pasos')
    await api.entrar(correo, CLAVE)
    const f = await api.empezarDosPasos()
    await expect(api.terminarDosPasos(f.id, '000000')).rejects.toThrow('no es correcto')
    await api.terminarDosPasos(f.id, codigoTotp(f.secreto))
    expect(await api.rpc('soy_admin')).toBe(true)
    await api.salir()
    const i = await api.entrar(correo, CLAVE)
    expect(i.listo).toBe(false)
    expect(api.sesion()).toBeNull()
    if (!i.listo) await i.terminar(codigoTotp(f.secreto))
    expect(await api.rpc('soy_admin')).toBe(true)
    await api.quitarDosPasos(f.id)
  })
})

describe('historial y copia', () => {
  it('importa 1.547 ventas una sola vez, y se puede deshacer', async () => {
    const { filas, total } = historialInventado(1547)
    const h = await leerHistorial(armarExcel([TITULOS, ...filas]))
    const mandar = () => api.rpc<{ id: string; cantidad: number; total: number }>('importar_historial', { p_huella: h.huella, p_filas: h.filas })
    const r = await mandar()
    expect([r.cantidad, r.total]).toEqual([1547, total])
    await expect(mandar()).rejects.toThrow('ya está importado')
    const q = "select count(*)::int c, sum(total)::int t, (select sum(monto)::int from venta_pagos p join ventas x on x.id = p.venta_id where x.origen = 'excel') p from ventas where origen = 'excel' and eliminado_en is null"
    expect((await l.db.query(q)).rows[0]).toEqual({ c: 1547, t: total, p: total })

    const copia = await armarCopia()
    expect(copia.tablas.ventas!.length).toBeGreaterThanOrEqual(1547)
    expect(copia.tablas.venta_pagos!.length).toBe((await l.db.query('select count(*)::int c from venta_pagos')).rows[0].c)

    await api.rpc('eliminar_importacion', { p_id: r.id, p_eliminado: true })
    expect((await l.db.query(q)).rows[0].c).toBe(0)
    expect((await mandar()).cantidad).toBe(1547)
  })
  it('la copia incluye todas las tablas', async () => {
    const { rows } = await l.db.query("select tablename t from pg_tables where schemaname = 'public'")
    expect(Object.keys(TABLAS_COPIA).sort()).toEqual(rows.map((r) => r.t).sort())
  })
  it('usa la fecha de hoy', () => expect(hoy()).toMatch(/^\d{4}-\d\d-\d\d$/))
})
