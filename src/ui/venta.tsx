import { useEffect, useRef, useState } from 'preact/hooks'
import { buscar, numero, plata } from '../dominio/texto.ts'
import { MEDIOS, nombreDe, TIPOS, type Medio, type Presentacion, type Producto, type Renglon } from '../dominio/tipos.ts'
import { agregar, aPagos, armarVenta, conCantidad, conGramos, falta, importe, renglon, sePuedeGuardar, total } from '../dominio/venta.ts'
import { avisar, eliminar, guardar, usarEstado } from '../estado.ts'

type Borrador = { renglones: Renglon[]; medio: Medio | null; partes: Partial<Record<Medio, number>> | null }
const vacio = (): Borrador => ({ renglones: [], medio: null, partes: null })
// Queda afuera de la pantalla: si vas a otra sección y volvés, la venta sigue ahí.
let enCurso = vacio()

const A_LA_VISTA = 12
const conTeclado = () => matchMedia('(pointer:fine)').matches

export function NuevaVenta() {
  const e = usarEstado()
  const [b, setB] = useState(enCurso)
  const [q, setQ] = useState('')
  const [verTodos, setVerTodos] = useState(false)
  const [p, setP] = useState<Producto | null>(null)
  const [pres, setPres] = useState<Presentacion | null>(null)
  const [guardando, setGuardando] = useState(false)
  const buscador = useRef<HTMLInputElement>(null)
  const gramos = useRef<HTMLInputElement>(null)
  const opciones = useRef<HTMLDivElement>(null)
  const irA = useRef<'buscador' | 'gramos' | 'opciones' | null>('buscador')

  const cambiar = (x: Partial<Borrador>) => { enCurso = { ...enCurso, ...x }; setB(enCurso) }
  const renglones = (f: (r: Renglon[]) => Renglon[]) => cambiar({ renglones: f(enCurso.renglones) })

  useEffect(() => {
    const d = irA.current
    irA.current = null
    if (d === 'gramos') gramos.current?.focus()
    else if (d && conTeclado()) (d === 'buscador' ? buscador.current : opciones.current?.querySelector('button'))?.focus()
  })

  const poner = (prod: Producto, pr: Presentacion, color: string) => {
    renglones((l) => agregar(l, renglon(prod, pr, color)))
    irA.current = pr.tipo === 'peso' ? 'gramos' : 'buscador'
    setP(null); setPres(null); setQ(''); setVerTodos(false)
  }
  const elegir = (prod: Producto, pr: Presentacion | null) => {
    if (pr && prod.colores.length <= 1) return poner(prod, pr, prod.colores[0]?.nombre ?? '')
    irA.current = 'opciones'
    setP(prod); setPres(pr)
  }
  const tocar = (prod: Producto) => elegir(prod, prod.presentaciones.length === 1 ? prod.presentaciones[0]! : null)

  const t = total(b.renglones)
  const resto = b.partes ? falta(t, b.partes) : 0
  const pagos = b.partes ? aPagos(b.partes) : b.medio ? [{ medio: b.medio, monto: t }] : []
  const listo = sePuedeGuardar(b.renglones, pagos)
  const orden = [...e.productos].sort((x, y) => (e.extras.vendidos[y.id] ?? 0) - (e.extras.vendidos[x.id] ?? 0) || x.nombre.localeCompare(y.nombre, 'es'))
  const hallados = buscar(orden, q)
  const lista = verTodos ? hallados : hallados.slice(0, A_LA_VISTA)

  const confirmar = async () => {
    if (!listo || guardando) return
    setGuardando(true)
    try {
      const v = armarVenta(crypto.randomUUID(), b.renglones, pagos)
      await guardar('ventas', v, { fn: 'guardar_venta', args: { v } })
      irA.current = 'buscador'
      cambiar(vacio())
      avisar(`Venta guardada: ${plata(v.total)}`, { deshacer: () => void eliminar('ventas', v.id, `Venta de ${plata(v.total)}`) })
    } catch {
      avisar('No se pudo guardar en este dispositivo. No cierres: anotá la venta en papel y avisá.', { error: true })
    } finally { setGuardando(false) }
  }
  const parte = (m: Medio, n: number) => cambiar({ partes: { ...enCurso.partes, [m]: n } })

  return (
    <>
      <h1>Nueva venta</h1>
      <div class="venta">
        <section class="tarjeta col">
          <h2>Qué se lleva</h2>
          {!p ? <>
            <input ref={buscador} type="search" aria-label="Buscar hilado" value={q} placeholder="Escribí el hilado, por ejemplo: nev" autocomplete="off"
              onInput={(x) => setQ(x.currentTarget.value)} onKeyDown={(x) => { if (x.key === 'Enter' && q && hallados[0]) { x.preventDefault(); tocar(hallados[0]) } }} />
            <div class={'fila hilados' + (verTodos ? ' todos' : '')}>
              {lista.map((x) => <button class="b s" key={x.id} onClick={() => tocar(x)}>{x.nombre}</button>)}
              {hallados.length > A_LA_VISTA && <button class="b s suave" onClick={() => setVerTodos(!verTodos)}>{verTodos ? 'Ver menos' : `Ver los ${hallados.length}`}</button>}
              {!hallados.length && <span class="gris">{e.productos.length ? 'No hay ningún hilado con ese nombre.' : <>Todavía no hay hilados. <a href="#productos">Cargá el primero</a>.</>}</span>}
            </div>
          </> : (
            <div class="col" ref={opciones}>
              {p.presentaciones.length > 1 && <div class="fila"><b class="num">{p.nombre}</b>
                {p.presentaciones.map((x) => <button class="b s" key={x.tipo} aria-pressed={pres?.tipo === x.tipo} onClick={() => elegir(p, x)}>
                  {nombreDe(TIPOS, x.tipo)}{x.gramos ? ` de ${x.gramos} g, ${plata(importe(1, x.gramos, x.precio_kilo))}` : ''}</button>)}
              </div>}
              {p.presentaciones.length === 1 && <b class="num">{p.nombre}</b>}
              {pres && <div class="fila colores">{p.colores.map((c) => <button class="b s fila" key={c.id} onClick={() => poner(p, pres, c.nombre)}><i class="muestra" style={{ background: c.hex }} />{c.nombre}</button>)}</div>}
              {!pres && <span class="gris">Tocá cómo lo lleva.</span>}
              <button class="b s suave izq" onClick={() => { irA.current = 'buscador'; setP(null); setPres(null) }}>Elegir otro hilado</button>
            </div>
          )}
          <div class="renglones">
            {!b.renglones.length && <p class="gris">Tocá el hilado y el color. Queda anotado acá solo.</p>}
            {b.renglones.map((r, i) => {
              const poner = (x: Renglon) => renglones((l) => l.map((y, j) => (j === i ? x : y)))
              const nombre = `${r.producto_nombre} ${r.color.toLowerCase()}`
              return (
                <div class="renglon" key={i}>
                  <span class="crece"><b>{nombre}</b><br /><span class="gris chico">{nombreDe(TIPOS, r.tipo)}{r.tipo !== 'peso' ? ` de ${r.gramos} g` : ''}</span></span>
                  {r.tipo === 'peso'
                    ? <label class="fila junto"><input ref={i === 0 ? gramos : undefined} class="gramos" aria-label={`Gramos de ${nombre}`} inputMode="numeric" value={r.gramos || ''}
                        onInput={(x) => poner(conGramos(r, numero(x.currentTarget.value)))} onKeyDown={(x) => { if (x.key === 'Enter') buscador.current?.focus() }} />g</label>
                    : <span class="fila junto">
                        <button class="b s" onClick={() => poner(conCantidad(r, r.cantidad - 1))} disabled={r.cantidad === 1} aria-label={`Uno menos de ${nombre}`}>−</button>
                        <b class="num cuanto">{r.cantidad}</b>
                        <button class="b s" onClick={() => poner(conCantidad(r, r.cantidad + 1))} aria-label={`Uno más de ${nombre}`}>+</button>
                      </span>}
                  <b class="importe">{plata(r.importe)}</b>
                  <button class="b s r" onClick={() => renglones((l) => l.filter((_, j) => j !== i))} aria-label={`Quitar ${nombre}`}>Quitar</button>
                </div>
              )
            })}
          </div>
        </section>
        <section class="tarjeta col">
          <h2>Cómo pagó</h2>
          <div class="fila sp total"><b>Total</b><span class="grande">{plata(t)}</span></div>
          {b.partes ? <>
            <div class="partes">{MEDIOS.map(([m, n]) => <label key={m}>{n}<input inputMode="numeric" placeholder="0" value={b.partes![m] || ''} onInput={(x) => parte(m, numero(x.currentTarget.value))} /></label>)}</div>
            <b role="status" class={resto === 0 && t > 0 ? 'bien' : 'falta'}>{t === 0 ? 'Todavía no hay nada anotado' : resto === 0 ? 'El pago está completo' : resto > 0 ? `Faltan ${plata(resto)}. Completar con:` : `Sobran ${plata(-resto)}`}</b>
            {resto > 0 && <div class="fila">{MEDIOS.filter(([m]) => !b.partes![m]).map(([m, n]) => <button class="b s" key={m} onClick={() => parte(m, resto)}>{n}</button>)}</div>}
          </> : <div class="opciones">{MEDIOS.map(([m, n]) => <button class="b" key={m} aria-pressed={b.medio === m} onClick={() => cambiar({ medio: m })}>{n}</button>)}</div>}
          <button class="b s suave" onClick={() => cambiar({ partes: b.partes ? null : {}, medio: null })}>{b.partes ? 'Pagó con un solo medio' : 'Pagó con más de un medio'}</button>
          <button class="b p guardar" disabled={!listo || guardando} onClick={() => void confirmar()}>Guardar venta</button>
        </section>
      </div>
    </>
  )
}
