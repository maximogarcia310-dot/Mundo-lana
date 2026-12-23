// Copia completa: baja todas las tablas a un archivo en la computadora.
import { leerTodo } from './api.ts'

/** Tablas y columna para ordenar. Una prueba controla que no falte ninguna. */
export const TABLAS_COPIA: Record<string, string> = {
  administradores: 'usuario_id', productos: 'id', presentaciones: 'id', colores: 'id', importaciones: 'id',
  ventas: 'id', venta_renglones: 'id', venta_pagos: 'id', salidas: 'id', copias: 'id', reservas: 'id', encargos: 'id',
  talleres: 'id', alumnas: 'id', taller_pagos: 'id', asistencias: 'id', stock_colores: 'producto_id,color_id,tipo',
}

export async function armarCopia(avance: (hechas: number, total: number) => void = () => {}) {
  const tablas: Record<string, unknown[]> = {}
  const nombres = Object.entries(TABLAS_COPIA)
  for (const [i, [t, orden]] of nombres.entries()) {
    tablas[t] = await leerTodo(`${t}?select=*`, orden)
    avance(i + 1, nombres.length)
  }
  return { sistema: 'Mundo Lana', version: 1, creada_en: new Date().toISOString(), tablas }
}
