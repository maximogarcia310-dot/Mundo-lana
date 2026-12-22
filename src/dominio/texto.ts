/** Sin acentos ni mayúsculas, para buscar. */
export const normal = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

/** Cada palabra buscada tiene que estar; primero lo que empieza igual. */
export function buscar<T extends { nombre: string }>(lista: T[], consulta: string): T[] {
  const q = normal(consulta)
  if (!q) return lista
  const palabras = q.split(/\s+/)
  return lista
    .map((x) => ({ x, n: normal(x.nombre) }))
    .filter(({ n }) => palabras.every((p) => n.includes(p)))
    .sort((a, b) => Number(b.n.startsWith(q)) - Number(a.n.startsWith(q)))
    .map(({ x }) => x)
}

export const plata = (n: number) =>
  (n < 0 ? '−' : '') + '$' + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/** Lee un número escrito a mano: "12.500", "$ 12500". Solo enteros. */
export const numero = (t: string) => Number(t.replace(/,\d*$/, '').replace(/\D/g, '').slice(0, 9)) || 0
