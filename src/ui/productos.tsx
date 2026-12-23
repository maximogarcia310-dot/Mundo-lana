import { useEffect, useState } from 'preact/hooks'
import { urlFoto } from '../datos/api.ts'
import { buscar, normal, numero, plata } from '../dominio/texto.ts'
import { nombreDe, TIPOS, type Color, type Producto, type Tipo } from '../dominio/tipos.ts'
import { importe } from '../dominio/venta.ts'
import { avisar, eliminar, estado, guardar, usarEstado } from '../estado.ts'
import { achicar } from '../foto.ts'

const GRAMOS: Record<Tipo, number | null> = { ovillo: 100, madeja: 150, peso: null, unidad: null }
const nuevo = (): Producto => ({ id: crypto.randomUUID(), nombre: '', descripcion: '', foto: null, novedad: false, sin_descuento: false, sin_color: false, actualizado_en: '', presentaciones: [] })

// Mientras la foto no terminó de subir, se muestra la que está en el dispositivo.
const subiendo = new Map<string, string>()
function fotoDe(ruta: string) {
  const datos = estado.cola.find((p) => p.foto?.ruta === ruta)?.foto?.datos
  if (!datos) return urlFoto(ruta)
  if (!subiendo.has(ruta)) subiendo.set(ruta, URL.createObjectURL(datos))
  return subiendo.get(ruta)!
}

function Muestra({ p, local }: { p: Producto; local?: string }) {
  const [rota, setRota] = useState('')
  const url = local ?? (p.foto ? fotoDe(p.foto) : '')
  if (url && rota !== url) return <img class="foto" src={url} alt="" loading="lazy" onError={() => setRota(url)} />
  return <span class="foto" style={{ background: '#E9DDF7' }} />
}

/** Una sola lista: lo que se suma acá aparece al vender cualquier producto. */
function Colores() {
  const e = usarEstado()
  const [c, setC] = useState({ nombre: '', hex: '#B79AD6' })
  const sumar = async (ev: Event) => {
    ev.preventDefault()
    const nombre = c.nombre.trim()
    if (!nombre) return avisar('Poné el nombre del color', { error: true })
    if (e.colores.some((x) => normal(x.nombre) === normal(nombre))) return avisar('Ese color ya está', { error: true })
    const nuevo: Color = { id: crypto.randomUUID(), nombre, hex: c.hex, foto: null }
    try {
      await guardar('colores', nuevo, { fn: 'guardar_color', args: { c: nuevo } })
      setC({ ...c, nombre: '' })
      avisar(`${nombre}: sumado para todos los productos`)
    } catch { avisar('No se pudo guardar en este dispositivo.', { error: true }) }
  }
  return (
    <details class="tarjeta">
      <summary><b>Colores ({e.colores.length})</b>, los mismos para todos los productos</summary>
      <div class="col">
        <div class="fila">{e.colores.map((x) => <button class="b s fila" key={x.id} aria-label={`Eliminar ${x.nombre}`} onClick={() => void eliminar('colores', x.id, x.nombre)}><i class="muestra" style={{ background: x.hex }} />{x.nombre} ✕</button>)}</div>
        <form class="fila abajo" onSubmit={(ev) => void sumar(ev)}>
          <label class="crece">Color nuevo<input value={c.nombre} maxLength={40} placeholder="Por ejemplo: Turquesa" onInput={(x) => setC({ ...c, nombre: x.currentTarget.value })} /></label>
          <label>Tono<input type="color" value={c.hex} onInput={(x) => setC({ ...c, hex: x.currentTarget.value })} /></label>
          <button class="b">Sumar color</button>
        </form>
        <p class="gris">Eliminar un color no toca las ventas ya anotadas.</p>
      </div>
    </details>
  )
}

export function Productos() {
  const e = usarEstado()
  const [q, setQ] = useState('')
  const [f, setF] = useState<Producto | null>(null)
  if (f) return <Formulario inicial={f} esNuevo={!e.productos.some((p) => p.id === f.id)} cerrar={() => { setF(null); scrollTo(0, 0) }} />
  const lista = buscar([...e.productos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), q)
  return (
    <>
      <div class="fila sp"><h1>Productos</h1><button class="b p" onClick={() => setF(nuevo())}>Nuevo producto</button></div>
      <label>Buscar<input type="search" value={q} onInput={(x) => setQ(x.currentTarget.value)} placeholder="Nombre del producto" autocomplete="off" /></label>
      <Colores />
      <section class="tarjeta">
        {!lista.length && <p class="gris">{e.productos.length ? 'No hay ningún producto con ese nombre.' : 'Todavía no hay productos cargados.'}</p>}
        {lista.map((p) => (
          <div class="li fila sp" key={p.id}>
            <Muestra p={p} />
            <div class="crece">
              <h3>{p.nombre}{p.novedad && <span class="etiqueta">Novedad</span>}</h3>
              {p.presentaciones.map((x) => <div class="chico" key={x.tipo}>{x.tipo === 'peso' ? `Por peso: ${plata(x.precio_kilo)} el kilo` : x.tipo === 'unidad' ? `Por unidad: ${plata(x.precio_kilo)}` : `${nombreDe(TIPOS, x.tipo)} de ${x.gramos} g: ${plata(importe(1, x.gramos!, x.precio_kilo))}`}</div>)}
              {(p.sin_color || p.sin_descuento) && <div class="gris chico">{[p.sin_color && 'No lleva color', p.sin_descuento && 'Sin descuento'].filter(Boolean).join('. ')}</div>}
            </div>
            <button class="b s" onClick={() => { setF(structuredClone(p)); scrollTo(0, 0) }}>Editar</button>
            <button class="b s r" onClick={() => void eliminar('productos', p.id, p.nombre)}>Eliminar</button>
          </div>
        ))}
      </section>
    </>
  )
}

function Formulario({ inicial, esNuevo, cerrar }: { inicial: Producto; esNuevo: boolean; cerrar: () => void }) {
  const [f, setF] = useState(inicial)
  const [foto, setFoto] = useState<{ datos: Blob; url: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const poner = (x: Partial<Producto>) => setF((a) => ({ ...a, ...x }))
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url) }, [foto])

  const elegirFoto = async (archivo?: File) => {
    if (!archivo) return
    setOcupado(true)
    try { const datos = await achicar(archivo); setFoto({ datos, url: URL.createObjectURL(datos) }) } catch (x) { avisar((x as Error).message, { error: true }) } finally { setOcupado(false) }
  }
  const alternar = (t: Tipo) => poner({
    presentaciones: f.presentaciones.some((x) => x.tipo === t) ? f.presentaciones.filter((x) => x.tipo !== t)
      : TIPOS.flatMap(([k]) => k === t ? [{ tipo: t, gramos: GRAMOS[t], precio_kilo: 0 }] : f.presentaciones.filter((x) => x.tipo === k)),
  })
  const cambiarPres = (t: Tipo, x: object) => poner({ presentaciones: f.presentaciones.map((y) => (y.tipo === t ? { ...y, ...x } : y)) })
  const mandar = async (ev: Event) => {
    ev.preventDefault()
    if (!f.nombre.trim()) return avisar('Falta el nombre', { error: true })
    if (!f.presentaciones.length) return avisar('Marcá cómo se vende: ovillo, madeja, por peso o por unidad', { error: true })
    if (f.presentaciones.some((x) => !x.precio_kilo || (GRAMOS[x.tipo] && !x.gramos))) return avisar('Faltan los gramos o el precio', { error: true })
    // El nombre del archivo es al azar: no cuenta nada del producto.
    const ruta = foto ? `${crypto.randomUUID()}.${foto.datos.type === 'image/webp' ? 'webp' : 'jpg'}` : f.foto
    const p: Producto = { ...f, nombre: f.nombre.trim(), foto: ruta, actualizado_en: new Date().toISOString() }
    setOcupado(true)
    try {
      await guardar('productos', p, { fn: 'guardar_producto', args: { p }, ...(foto ? { foto: { ruta: ruta!, datos: foto.datos } } : {}) })
      avisar(`${p.nombre}: guardado`)
      cerrar()
    } catch { avisar('No se pudo guardar en este dispositivo.', { error: true }) } finally { setOcupado(false) }
  }
  return (
    <>
      <h1>{esNuevo ? 'Nuevo producto' : `Editar ${inicial.nombre}`}</h1>
      <form class="tarjeta col formulario" onSubmit={mandar}>
        <label>Nombre<input value={f.nombre} maxLength={80} onInput={(x) => poner({ nombre: x.currentTarget.value })} /></label>
        <label>Descripción (se ve en el catálogo)<textarea rows={2} maxLength={1000} value={f.descripcion} onInput={(x) => poner({ descripcion: x.currentTarget.value })} /></label>
        <div class="fila"><Muestra p={f} local={foto?.url} /><label class="crece">Foto<input type="file" accept="image/*" onChange={(x) => void elegirFoto(x.currentTarget.files?.[0])} /></label></div>
        <b>Cómo se vende</b>
        {TIPOS.map(([t, n]) => {
          const x = f.presentaciones.find((y) => y.tipo === t)
          return (
            <div class="caja" key={t}>
              <button type="button" class="b s" aria-pressed={!!x} onClick={() => alternar(t)}>{n}</button>
              {x && <div class="fila abajo">
                {GRAMOS[t] && <label class="crece">Gramos que pesa<input inputMode="numeric" value={x.gramos || ''} onInput={(y) => cambiarPres(t, { gramos: numero(y.currentTarget.value) })} /></label>}
                <label class="crece">{t === 'unidad' ? 'Precio de cada una' : 'Precio por kilo'}<input inputMode="numeric" value={x.precio_kilo ? x.precio_kilo.toLocaleString('es-AR') : ''} onInput={(y) => cambiarPres(t, { precio_kilo: numero(y.currentTarget.value) })} /></label>
                {t !== 'unidad' && <div class="crece">{t === 'peso' ? 'Los 100 g salen' : `Cada ${t} sale`}<div class="num">{plata(importe(1, t === 'peso' ? 100 : x.gramos ?? 0, x.precio_kilo))}</div></div>}
              </div>}
            </div>
          )
        })}
        <b>Opciones</b>
        <button type="button" class="b s izq" aria-pressed={!!f.sin_color} onClick={() => poner({ sin_color: !f.sin_color })}>No lleva color, como las agujas</button>
        <button type="button" class="b s izq" aria-pressed={f.novedad} onClick={() => poner({ novedad: !f.novedad })}>Mostrar como novedad en el catálogo</button>
        <button type="button" class="b s izq" aria-pressed={!!f.sin_descuento} onClick={() => poner({ sin_descuento: !f.sin_descuento })}>No hacerle descuento por efectivo o transferencia</button>
        <p class="gris">Cambiar el precio no toca las ventas ya anotadas.</p>
        <div class="fila"><button class="b p" disabled={ocupado}>Guardar producto</button><button type="button" class="b" onClick={cerrar}>Cancelar</button></div>
      </form>
    </>
  )
}
