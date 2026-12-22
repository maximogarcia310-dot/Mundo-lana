import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { configurada } from './datos/api.ts'
import { cerrarAviso, sincronizar, usarEstado } from './estado.ts'
import { Entrar } from './ui/entrar.tsx'
import { Inicio } from './ui/inicio.tsx'
import { NuevaVenta } from './ui/venta.tsx'

// Lo que se usa menos se carga aparte, así Nueva venta abre rápido.
const aparte = (traer: () => Promise<ComponentType>) => {
  let listo: ComponentType | undefined
  return function Aparte() {
    const [C, set] = useState<{ c?: ComponentType; error?: boolean }>({ c: listo })
    useEffect(() => { if (!listo) traer().then((c) => { listo = c; set({ c }) }, () => set({ error: true })) }, [])
    return C.c ? <C.c /> : <p class="tarjeta">{C.error ? 'No se pudo abrir. Cerrá y volvé a entrar.' : 'Abriendo…'}</p>
  }
}
const SECCIONES: [ruta: string, nombre: string, corto: string, pantalla: ComponentType][] = [
  ['inicio', 'Inicio', 'Inicio', Inicio],
  ['venta', 'Nueva venta', 'Venta', NuevaVenta],
  ['salidas', 'Salidas', 'Salidas', aparte(() => import('./ui/salidas.tsx').then((m) => m.Salidas))],
  ['productos', 'Productos', 'Productos', aparte(() => import('./ui/productos.tsx').then((m) => m.Productos))],
  ['ajustes', 'Ajustes', 'Ajustes', aparte(() => import('./ui/ajustes.tsx').then((m) => m.Ajustes))],
]
const ruta = () => { const h = location.hash.slice(1); return SECCIONES.some((s) => s[0] === h) ? h : 'inicio' }

export function App() {
  const e = usarEstado()
  const [r, setR] = useState(ruta)
  const [nueva, setNueva] = useState<ServiceWorker | null>(null)
  useEffect(() => {
    const f = () => { setR(ruta()); scrollTo(0, 0) }
    const v = (x: Event) => setNueva((x as CustomEvent<ServiceWorker>).detail)
    addEventListener('hashchange', f)
    addEventListener('version-nueva', v)
    return () => { removeEventListener('hashchange', f); removeEventListener('version-nueva', v) }
  }, [])
  const actualizar = () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    nueva?.postMessage('actualizar')
  }
  const aviso = e.aviso && (
    <div class={'aviso' + (e.aviso.error ? ' malo' : '')} role="status">
      <span>{e.aviso.texto}</span>
      {e.aviso.deshacer
        ? <button class="b s" onClick={() => { const f = e.aviso!.deshacer!; cerrarAviso(); f() }}>Deshacer</button>
        : <button class="b s" onClick={cerrarAviso}>Cerrar</button>}
    </div>
  )
  if (!configurada()) return <main class="solo"><h1>Mundo Lana</h1><p class="tarjeta">El sistema todavía no está conectado a su base de datos.</p></main>
  if (!e.adentro) return <>{<Entrar />}{aviso}</>

  const Pantalla = SECCIONES.find((s) => s[0] === r)![3]
  const errores = e.cola.filter((p) => p.error).length
  const faltan = e.cola.length - errores
  return (
    <div class="marco">
      <nav class="menu" aria-label="Secciones">
        <b class="marca">Mundo Lana</b>
        {SECCIONES.map(([id, nombre, corto]) => (
          <a key={id} href={'#' + id} class={id === r ? 'on' : ''} aria-current={id === r ? 'page' : undefined}>
            <span class="ancho">{nombre}</span><span class="angosto">{corto}</span>
          </a>
        ))}
      </nav>
      <main class="pantalla">
        {nueva && <div class="franja"><span>Hay una versión nueva del sistema.</span><button class="b s" onClick={actualizar}>Actualizar</button></div>}
        {errores > 0 && <div class="franja mala"><span>{errores === 1 ? 'Hay 1 cambio que no se pudo guardar.' : `Hay ${errores} cambios que no se pudieron guardar.`}</span><a class="b s" href="#ajustes">Ver</a></div>}
        {e.conexion === 'sin_red' && (
          <div class="franja">
            <span>Sin internet. {faltan ? (faltan === 1 ? 'Falta subir 1 cambio: está guardado acá.' : `Faltan subir ${faltan} cambios: están guardados acá.`) : 'Podés seguir vendiendo.'}</span>
            <button class="b s" onClick={() => void sincronizar({ bajar: true })}>Reintentar</button>
          </div>
        )}
        <Pantalla />
      </main>
      {aviso}
    </div>
  )
}
