export type Tipo = 'ovillo' | 'madeja' | 'peso' | 'unidad'
export type Turno = 'mañana' | 'tarde' | 'sin_anotar'
export type Medio = 'efectivo' | 'transferencia' | 'qr' | 'debito' | 'credito'

export const MEDIOS: [Medio, string][] = [
  ['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['qr', 'QR'], ['debito', 'Débito'], ['credito', 'Crédito'],
]
export const TIPOS: [Tipo, string][] = [['ovillo', 'Ovillo'], ['madeja', 'Madeja'], ['peso', 'Por peso'], ['unidad', 'Por unidad']]
/** Gramos de arranque al cargar un producto. Sin gramos: por peso y por unidad. */
export const GRAMOS: Record<Tipo, number | null> = { ovillo: 100, madeja: 150, peso: null, unidad: null }
export const SALIDAS: [string, string][] = [
  ['proveedores', 'Proveedores'], ['alquiler', 'Alquiler'], ['expensas', 'Expensas'], ['epec', 'Epec'], ['agua', 'Agua'],
  ['municipalidad', 'Municipalidad'], ['monotributo', 'Monotributo'], ['contadora', 'Contadora'], ['envios', 'Envíos'], ['otros', 'Otros'],
]
export const nombreDe = <T extends string>(lista: [T, string][], clave: T) => lista.find((x) => x[0] === clave)?.[1] ?? clave

export const enFrase = (m: Medio) => (m === 'qr' ? 'QR' : nombreDe(MEDIOS, m).toLowerCase())

/** En `unidad`, `precio_kilo` es el precio de una unidad y no hay gramos. */
export type Presentacion = { tipo: Tipo; gramos: number | null; precio_kilo: number }
/** La lista de colores es una sola y vale para todos los productos. */
export type Color = { id: string; nombre: string; hex: string; foto: string | null; eliminado_en?: string | null }
export type Producto = {
  id: string; nombre: string; descripcion: string; foto: string | null; novedad: boolean
  /** No se le hace el descuento por pagar en efectivo o transferencia. */
  sin_descuento?: boolean
  /** Agujas y cosas así: al vender no pregunta el color. */
  sin_color?: boolean
  actualizado_en: string; eliminado_en?: string | null
  presentaciones: Presentacion[]
}
export type Renglon = {
  producto_id: string | null; producto_nombre: string; tipo: Tipo; color: string
  cantidad: number; gramos: number; precio_kilo: number; importe: number
  sin_descuento?: boolean
}
export type Pago = { medio: Medio; monto: number }
export type Venta = {
  id: string; fecha_hora: string | null; fecha: string; turno: Turno
  /** Lo que se cobró, ya con el descuento restado. */
  total: number; descuento?: number
  origen: 'sistema' | 'excel'; eliminado_en?: string | null
  renglones: Renglon[]; pagos: Pago[]
}
export type Salida = {
  id: string; fecha: string; tipo: string; monto: number; medio: Medio; detalle: string; eliminado_en?: string | null
}
