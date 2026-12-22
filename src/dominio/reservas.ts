// Reglas de reservas. La pantalla llega en la etapa 3.
import { sumarDias } from './fechas.ts'

export const DIAS_RESERVA = 15
export const vence = (fecha: string) => sumarDias(fecha, DIAS_RESERVA)
/** El día 15 todavía vale: se avisa recién cuando ya pasó. */
export const estaVencida = (fecha: string, hoy: string) => hoy > vence(fecha)
