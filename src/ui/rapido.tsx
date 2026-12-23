import { useEffect, useRef, useState } from 'preact/hooks'
import { normal, numero, plata } from '../dominio/texto.ts'
import { GRAMOS, TIPOS, type Producto, type Tipo } from '../dominio/tipos.ts'
import { importe } from '../dominio/venta.ts'
import { avisar, guardar, usarEstado } from '../estado.ts'

/** Carga un producto con lo mínimo, sin salir de la venta. La foto y lo demás se completan después en Productos. */
export function ProductoRapido({ nombre: inicial, listo, cancelar }: { nombre: string; listo: (p: Producto) => void; cancelar: () => void }) {
  const e = usarEstado()
  const [nombre, setNombre] = useState(inicial.charAt(0).toUpperCase() + inicial.slice(1))
  const [tipo, setTipo] = useState<Tipo | null>(null)
  const [gramos, setGramos] = useState(0)
  const [precio, setPrecio] = useState(0)
  const [sinColor, setSinColor] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const formas = useRef<HTMLDivElement>(null)
  const campoPrecio = useRef<HTMLInputElement>(null)
  useEffect(() => { formas.current?.querySelector('button')?.focus() }, [])
  useEffect(() => { if (tipo) campoPrecio.current?.focus() }, [tipo])

  const elegirTipo = (t: Tipo) => { setTipo(t); setGramos(GRAMOS[t] ?? 0); setSinColor(t === 'unidad') }
  const mandar = async (ev: Event) => {
    ev.preventDefault()
    const n = nombre.trim()
    if (!n) return avisar('Falta el nombre', { error: true })
    if (e.productos.some((p) => normal(p.nombre) === normal(n))) return avisar(`${n} ya está cargado: buscalo por el nombre`, { error: true })
    if (!tipo) return avisar('Tocá cómo se vende', { error: true })
    if (!precio || (GRAMOS[tipo] && !gramos)) return avisar('Faltan los gramos o el precio', { error: true })
    const p: Producto = {
      id: crypto.randomUUID(), nombre: n, descripcion: '', foto: null, novedad: false, sin_descuento: false, sin_color: sinColor,
      actualizado_en: new Date().toISOString(), presentaciones: [{ tipo, gramos: GRAMOS[tipo] ? gramos : null, precio_kilo: precio }],
    }
    setOcupado(true)
    try { await guardar('productos', p, { fn: 'guardar_producto', args: { p } }) } catch {
      setOcupado(false)
      return avisar('No se pudo guardar en este dispositivo.', { error: true })
    }
    listo(p)
  }
  return (
    <form class="caja col rapido" onSubmit={(ev) => void mandar(ev)}>
      <label>Producto nuevo<input value={nombre} maxLength={80} onInput={(x) => setNombre(x.currentTarget.value)} /></label>
      <div class="fila" ref={formas} role="group" aria-label="Cómo se vende">
        {TIPOS.map(([t, n]) => <button type="button" class="b s" key={t} aria-pressed={tipo === t} onClick={() => elegirTipo(t)}>{n}</button>)}
      </div>
      {tipo && <div class="fila abajo">
        {GRAMOS[tipo] && <label class="crece">Gramos que pesa<input name="gramos" inputMode="numeric" value={gramos || ''} onInput={(x) => setGramos(numero(x.currentTarget.value))} /></label>}
        <label class="crece">{tipo === 'unidad' ? 'Precio de cada una' : 'Precio por kilo'}<input name="precio" ref={campoPrecio} inputMode="numeric" value={precio ? precio.toLocaleString('es-AR') : ''} onInput={(x) => setPrecio(numero(x.currentTarget.value))} /></label>
        {tipo !== 'unidad' && <div class="crece">{tipo === 'peso' ? 'Los 100 g salen' : `Cada ${tipo} sale`}<div class="num">{plata(importe(1, tipo === 'peso' ? 100 : gramos, precio))}</div></div>}
      </div>}
      <div class="fila">
        <button class="b s p" disabled={ocupado}>Cargar y anotar en la venta</button>
        <button type="button" class="b s" aria-pressed={sinColor} onClick={() => setSinColor(!sinColor)}>No lleva color</button>
        <button type="button" class="b s suave" onClick={cancelar}>Cancelar</button>
      </div>
    </form>
  )
}
