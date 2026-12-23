import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { buscar } from '../dominio/texto.ts'
import { traerHilados, urlFoto, type Hilado } from './datos.ts'
import { consultar, DIRECCION, HORARIOS, INSTAGRAM, MAPA, preguntarTalleres, saludar } from './tienda.ts'

const TITULO = document.title
const LILA = '#B79AD6'

const Ovillo = ({ hex = LILA }: { hex?: string }) => (
  <svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="48" r="36" fill={hex} stroke="#0003" />
    <g fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2.4" stroke-linecap="round">
      <path d="M19 36Q50 12 80 30M15 48Q50 20 85 44M16 60Q48 34 84 58M24 72Q50 48 77 70" />
      <path d="M38 15Q22 48 46 83M52 13Q38 48 62 82M66 16Q56 48 75 74" />
    </g>
    <path d="M70 78Q84 94 96 84" fill="none" stroke={hex} stroke-width="3.5" stroke-linecap="round" />
  </svg>
)

/** La foto y, si falta o no carga, un ovillo dibujado. */
function Imagen({ foto, alt, hex, enseguida }: { foto: string | null; alt: string; hex?: string; enseguida?: boolean }) {
  const [rota, setRota] = useState<string | null>(null)
  return (
    <span class="imagen">
      {foto && foto !== rota
        ? <img src={urlFoto(foto)} alt={alt} loading={enseguida ? 'eager' : 'lazy'} decoding="async" onError={() => setRota(foto)} />
        : <Ovillo hex={hex} />}
    </span>
  )
}

const Whatsapp = ({ href, children }: { href: string; children: ComponentChildren }) => (
  <a class="b w" href={href} target="_blank" rel="noopener noreferrer">{children}</a>
)

const elegido = () => location.hash.slice(1)

export function Catalogo() {
  const [hilados, setHilados] = useState<Hilado[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [id, setId] = useState(elegido)
  const [q, setQ] = useState('')
  const vuelta = useRef({ id: '', alto: 0 })

  const traer = () => { setFallo(false); traerHilados().then(setHilados, () => setFallo(true)) }
  useEffect(() => {
    traer()
    const f = () => setId(elegido())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  const hilado = hilados?.find((h) => h.id === id)
  useLayoutEffect(() => {
    document.title = hilado ? `${hilado.nombre} | Mundo Lana` : TITULO
    // Al volver, la lista queda donde estaba.
    if (id || !vuelta.current.id) return
    scrollTo(0, vuelta.current.alto)
    document.querySelector<HTMLElement>(`[data-hilado="${vuelta.current.id}"]`)?.focus({ preventScroll: true })
  }, [id, hilado])

  if (hilado) return <Detalle key={hilado.id} h={hilado} />
  const abrir = (h: Hilado) => () => { vuelta.current = { id: h.id, alto: scrollY } }
  const lista = buscar(hilados ?? [], q)
  const novedades = (hilados ?? []).filter((h) => h.novedad)
  return (
    <main class="catalogo">
      <header class="portada">
        <p class="nombre"><img src={`${import.meta.env.BASE_URL}icono.svg`} alt="" width="44" height="44" />Mundo Lana</p>
        <h1>Nuestros hilados</h1>
        <p>Tocá un hilado para ver los colores y consultanos por WhatsApp. Hacemos envíos a todo el país.</p>
      </header>

      {fallo && <section class="tarjeta col" role="alert">
        <p>No pudimos mostrar los hilados. Puede ser la conexión.</p>
        <button class="b p izq" onClick={traer}>Probar de nuevo</button>
        <p>También podés escribirnos y te contamos qué tenemos.</p>
        <Whatsapp href={saludar()}>Escribir por WhatsApp</Whatsapp>
      </section>}
      {!fallo && !hilados && <p class="tarjeta" role="status">Buscando los hilados…</p>}
      {hilados && id && <p class="tarjeta" role="status">No encontramos ese hilado. Mirá los demás acá abajo.</p>}
      {hilados?.length === 0 && <section class="tarjeta col">
        <p>Todavía estamos armando el catálogo. Escribinos y te contamos qué tenemos.</p>
        <Whatsapp href={saludar()}>Escribir por WhatsApp</Whatsapp>
      </section>}

      {novedades.length > 0 && !q.trim() && <section class="col">
        <h2>Novedades</h2>
        <div class="novedades">
          {novedades.map((h) => (
            <a class="novedad" key={h.id} href={'#' + h.id} onClick={abrir(h)}>
              <Imagen foto={h.foto} alt="" enseguida />
              <span><b>{h.nombre}</b>{h.descripcion && <span class="descripcion">{h.descripcion}</span>}</span>
            </a>
          ))}
        </div>
      </section>}

      {!!hilados?.length && <section class="col" aria-label="Todos los hilados">
        <label class="buscador">Buscar un hilado
          <input type="search" value={q} placeholder="Escribí el nombre" autocomplete="off" enterkeyhint="search" onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
        {!lista.length && <div class="tarjeta col" role="status">
          <p>No encontramos “{q.trim()}”. Preguntanos y te ayudamos.</p>
          <Whatsapp href={consultar(q.trim())}>Preguntar por WhatsApp</Whatsapp>
        </div>}
        <div class="grilla">
          {lista.map((h) => (
            <a class="hilado" key={h.id} data-hilado={h.id} href={'#' + h.id} onClick={abrir(h)}>
              <Imagen foto={h.foto} alt="" />
              <span class="datos">
                <b class="titulo">{h.nombre}</b>
                {h.colores.length > 0 && <span class="puntos" aria-hidden="true">
                  {h.colores.slice(0, 7).map((c) => <i class="muestra" key={c.nombre} style={{ background: c.hex }} />)}
                </span>}
                <b class="ver">{h.colores.length ? 'Ver colores' : 'Ver más'}</b>
              </span>
            </a>
          ))}
        </div>
      </section>}

      <section class="tarjeta col">
        <h2>Talleres</h2>
        <p>Damos talleres en el local. Escribinos y te contamos los días y horarios.</p>
        <Whatsapp href={preguntarTalleres()}>Preguntar por los talleres</Whatsapp>
      </section>

      <section class="tarjeta col">
        <h2>Dónde estamos</h2>
        <p><b>{DIRECCION}</b></p>
        <p>{HORARIOS.map((x) => <span class="renglon-horario" key={x}>{x}</span>)}</p>
        <div class="botones">
          <Whatsapp href={saludar()}>Escribir por WhatsApp</Whatsapp>
          <a class="b" href={MAPA} target="_blank" rel="noopener noreferrer">Cómo llegar</a>
          <a class="b" href={INSTAGRAM} target="_blank" rel="noopener noreferrer">Ver Instagram</a>
        </div>
      </section>
      <footer><a href={`${import.meta.env.BASE_URL}sistema/`}>Ingreso del negocio</a></footer>
    </main>
  )
}

function Detalle({ h }: { h: Hilado }) {
  const [nombre, setNombre] = useState('')
  const titulo = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => { scrollTo(0, 0); titulo.current?.focus({ preventScroll: true }) }, [])
  const color = h.colores.find((c) => c.nombre === nombre)
  return (
    <main class="catalogo">
      <a class="b izq" href="#">Volver a los hilados</a>
      <div class="detalle">
        <Imagen foto={color?.foto ?? h.foto} alt={h.nombre + (color?.foto ? `, color ${color.nombre.toLowerCase()}` : '')} hex={color?.hex} enseguida />
        <div class="col">
          <h1 ref={titulo} tabIndex={-1}>{h.nombre}</h1>
          {h.descripcion && <p class="descripcion">{h.descripcion}</p>}
          {h.colores.length > 0 && <>
            <h2>Tocá el color que te gusta (hay {h.colores.length})</h2>
            <div class="paleta">
              {h.colores.map((c) => (
                <button key={c.nombre} aria-pressed={c.nombre === nombre} onClick={() => setNombre(c.nombre === nombre ? '' : c.nombre)}>
                  <i style={{ background: c.hex }} />{c.nombre}
                </button>
              ))}
            </div>
          </>}
          <div class="consulta">
            {h.colores.length > 0 && <p role="status">{color ? <>Color elegido: <b>{color.nombre}</b></> : 'También podés consultar sin elegir color.'}</p>}
            <Whatsapp href={consultar(h.nombre, color?.nombre)}>Consultar por WhatsApp</Whatsapp>
          </div>
        </div>
      </div>
    </main>
  )
}
