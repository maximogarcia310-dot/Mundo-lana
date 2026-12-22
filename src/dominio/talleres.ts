// Reglas de clases. La pantalla llega en la etapa 3.
type Asistencia = { vino: boolean }
type Compra = { clases_compradas: number; pagado?: boolean }

const vinieron = (a: Asistencia[]) => a.filter((x) => x.vino).length
const compradas = (c: Compra[]) => c.reduce((s, x) => s + x.clases_compradas, 0)

/** Paga el mes: si falta, la clase no se descuenta y queda guardada. */
export const clasesQueQuedan = (compras: Compra[], asistencias: Asistencia[]) =>
  Math.max(0, compradas(compras) - vinieron(asistencias))

/** Paga por clase: debe cada clase a la que vino y todavía no pagó. */
export const clasesQueDebe = (compras: Compra[], asistencias: Asistencia[]) =>
  Math.max(0, vinieron(asistencias) - compradas(compras.filter((c) => c.pagado)))
