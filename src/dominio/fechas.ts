import type { Turno } from './tipos.ts'

// Todo se calcula en la hora de Córdoba, aunque el dispositivo tenga otra zona.
const partes = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Cordoba', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

export function ahoraLocal(d = new Date()): { fecha: string; hora: string; turno: Turno } {
  const p: Record<string, string> = {}
  for (const x of partes.formatToParts(d)) p[x.type] = x.value
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, turno: Number(p.hour) < 14 ? 'mañana' : 'tarde' }
}
export const hoy = () => ahoraLocal().fecha

const dia = (f: string) => new Date(f + 'T12:00:00Z')
export const sumarDias = (f: string, n: number) => new Date(dia(f).getTime() + n * 864e5).toISOString().slice(0, 10)
export const diasEntre = (a: string, b: string) => Math.round((dia(b).getTime() - dia(a).getTime()) / 864e5)

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const largo = (f: string) => `${DIAS[dia(f).getUTCDay()]} ${dia(f).getUTCDate()} de ${MESES[dia(f).getUTCMonth()]}`
export const corto = (f: string) => `${DIAS[dia(f).getUTCDay()]!.toLowerCase()} ${dia(f).getUTCDate()}/${dia(f).getUTCMonth() + 1}`
