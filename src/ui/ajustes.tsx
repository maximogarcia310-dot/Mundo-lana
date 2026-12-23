import { useEffect, useState } from 'preact/hooks'
import * as api from '../datos/api.ts'
import { armarCopia } from '../datos/copia.ts'
import type { Historial } from '../datos/excel.ts'
import { transaccion, type Pendiente, type Tabla } from '../datos/local.ts'
import { ahoraLocal, corto } from '../dominio/fechas.ts'
import { plata } from '../dominio/texto.ts'
import { avisar, cambio, cerrarSesion, estado, recargar, sincronizar, usarEstado } from '../estado.ts'

const mensaje = (e: unknown) => (e instanceof api.ErrorRed ? 'Para esto hace falta internet.' : (e as Error).message)
const cuando = (t: string) => { const l = ahoraLocal(new Date(t)); return `${corto(l.fecha)} a las ${l.hora}` }

export function Ajustes() {
  return <><h1>Ajustes</h1><Trabados /><div class="dos"><Copia /><Importar /><Dispositivos /><DosPasos /><Salir /></div></>
}

function Trabados() {
  const e = usarEstado()
  const [seguro, setSeguro] = useState<number | null>(null)
  const malos = e.cola.filter((p) => p.error)
  if (!malos.length) return null
  const nombre = (p: Pendiente) => ({ guardar_venta: 'Venta', guardar_salida: 'Salida', guardar_producto: 'Producto', guardar_color: 'Color', marcar_eliminado: 'Eliminar o deshacer' })[p.fn] ?? p.fn
  const detalle = (p: Pendiente) => { const a = p.args as any; return a.v ? ` de ${plata(a.v.total)}` : a.s ? ` de ${plata(a.s.monto)}` : a.p ? ` ${a.p.nombre}` : a.c ? ` ${a.c.nombre}` : '' }
  const descartar = async (p: Pendiente) => {
    const tabla = ({ guardar_venta: 'ventas', guardar_salida: 'salidas', guardar_producto: 'productos', guardar_color: 'colores' } as Record<string, Tabla>)[p.fn]
    await transaccion(['cola', ...(tabla ? [tabla] : [])], (t) => { t('cola').delete(p.n!); if (tabla) t(tabla).delete(p.ids[0]!) })
    await recargar()
    void sincronizar({ bajar: true })
  }
  return (
    <section class="tarjeta col borde-malo">
      <h2>Cambios que no se pudieron guardar</h2>
      <p>Siguen en este dispositivo. Probá de nuevo o avisale a Máximo.</p>
      {malos.map((p) => <div class="li fila sp" key={p.n}><span class="crece"><b>{nombre(p)}{detalle(p)}</b><br /><span class="gris chico">{p.error}</span></span>
        <button class="b s r" onClick={() => (seguro === p.n ? void descartar(p) : setSeguro(p.n!))}>{seguro === p.n ? 'Sí, descartar para siempre' : 'Descartar'}</button></div>)}
      <button class="b izq" onClick={() => void sincronizar({ reintentarErrores: true, bajar: true })}>Probar de nuevo</button>
    </section>
  )
}

function Copia() {
  const e = usarEstado()
  const [avance, setAvance] = useState('')
  const bajar = async () => {
    setAvance('Armando la copia…')
    try {
      if (await sincronizar() === 'sin_red') throw new api.ErrorRed()
      const c = await armarCopia((a, b) => setAvance(`Armando la copia: ${a} de ${b}`))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify(c)], { type: 'application/json' }))
      a.download = `copia-mundo-lana-${ahoraLocal().fecha}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
      await api.rpc('registrar_copia')
      estado.extras = { ...estado.extras, copia: new Date().toISOString() }
      cambio()
      avisar('Copia bajada. Está en la carpeta Descargas.')
    } catch (x) { avisar(mensaje(x), { error: true }) } finally { setAvance('') }
  }
  return (
    <section class="tarjeta col">
      <h2>Copia completa</h2>
      <p>Baja todo el negocio a un archivo. Guardalo en la computadora del negocio y en un pendrive. No lo mandes por WhatsApp ni lo subas a internet.</p>
      <p class="gris">{e.extras.copia ? `Última copia: ${cuando(e.extras.copia)}` : 'Todavía no hay copias.'}</p>
      <button class="b p izq" disabled={!!avance} onClick={() => void bajar()}>{avance || 'Bajar copia completa'}</button>
    </section>
  )
}

type Importacion = { id: string; cantidad: number; total: number; creado_en: string }
function Importar() {
  const { conexion } = usarEstado()
  const [vigente, setVigente] = useState<Importacion | null | undefined>(undefined)
  const [h, setH] = useState<Historial | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const mirar = () => api.leer<Importacion>('importaciones?select=id,cantidad,total,creado_en&eliminado_en=is.null').then((r) => { setVigente(r[0] ?? null); setError('') }, (x) => setError(mensaje(x)))
  useEffect(() => { void mirar() }, [conexion]) // al volver internet, se fija de nuevo
  const abrir = async (archivo?: File) => {
    if (!archivo) return
    setH(null); setError('')
    try {
      const { leerHistorial } = await import('../datos/excel.ts')
      setH(await leerHistorial(new Uint8Array(await archivo.arrayBuffer())))
    } catch (x) { setError((x as Error).message) }
  }
  const importar = async () => {
    setOcupado(true)
    try {
      const r = await api.rpc<{ cantidad: number; total: number }>('importar_historial', { p_huella: h!.huella, p_filas: h!.filas }, 60000)
      avisar(`Entraron ${r.cantidad.toLocaleString('es-AR')} ventas por ${plata(r.total)}`)
      setH(null)
    } catch (x) {
      // Si se cortó justo al final, puede haber entrado: por eso se vuelve a mirar.
      setError(x instanceof api.ErrorRed ? 'Se cortó la conexión. Fijate acá si quedó importado antes de repetir.' : (x as Error).message)
    }
    await mirar()
    setOcupado(false)
  }
  const sacar = async (id: string, si: boolean) => {
    try {
      await api.rpc('eliminar_importacion', { p_id: id, p_eliminado: si })
      await mirar()
      avisar(si ? 'Historial eliminado' : 'Listo, volvió', si ? { deshacer: () => void sacar(id, false) } : {})
    } catch (x) { avisar(mensaje(x), { error: true }) }
  }
  return (
    <section class="tarjeta col">
      <h2>Historial del Excel</h2>
      {vigente ? <>
        <p>Ya está importado: <b>{vigente.cantidad.toLocaleString('es-AR')} ventas</b> por <b>{plata(vigente.total)}</b>, el {cuando(vigente.creado_en)}.</p>
        <p class="gris">Estas ventas cuentan para los totales, los días y los medios de pago. No cuentan para hilados, colores ni horas, porque el Excel no lo tenía.</p>
        <button class="b r izq" onClick={() => void sacar(vigente.id, true)}>Eliminar el historial importado</button>
      </> : vigente === null && <>
        <p>Elegí el archivo del historial. Se lee en esta computadora y, antes de guardar nada, te muestra la cantidad y el total.</p>
        <label>Archivo de Excel<input type="file" accept=".xlsx" onChange={(x) => void abrir(x.currentTarget.files?.[0])} /></label>
        {h && <div class="caja col">
          <div class="fila sp"><div>Ventas<div class="grande">{h.filas.length.toLocaleString('es-AR')}</div></div><div>Total<div class="num">{plata(h.total)}</div></div></div>
          <p>Van del {corto(h.desde)}/{h.desde.slice(0, 4)} al {corto(h.hasta)}/{h.hasta.slice(0, 4)}. {h.filas.length !== 1547 && <b class="falta">Se esperaban 1.547 ventas. Revisá antes de seguir.</b>}</p>
          {h.descuadres.length > 0 && <details><summary>En {h.descuadres.length} ventas los medios de pago no suman el total. Entran con el total del Excel.</summary><p>{h.descuadres.slice(0, 200).join(', ')}</p></details>}
          {h.problemas.length > 0 && <details><summary><b class="falta">{h.problemas.length} filas no se pudieron leer y no entran</b></summary><p>{h.problemas.slice(0, 200).map((p) => <div key={p}>{p}</div>)}</p></details>}
          <p class="gris">Estas ventas no van a contar para hilados, colores ni horas, porque el Excel no lo tiene.</p>
          <button class="b p" disabled={ocupado} onClick={() => void importar()}>{ocupado ? 'Importando…' : `Importar ${h.filas.length.toLocaleString('es-AR')} ventas`}</button>
        </div>}
      </>}
      {error && <p class="error" role="alert">{error}</p>}
    </section>
  )
}

type Dispositivo = { id: string; quien: string; navegador: string | null; desde: string; ultimo_uso: string; es_este: boolean }
const aparato = (n: string | null) => {
  const t = n ?? ''
  const donde = /iPhone|iPad/.test(t) ? 'iPhone o iPad' : /Android/.test(t) ? 'Celular Android' : /Windows/.test(t) ? 'Computadora con Windows' : /Mac/.test(t) ? 'Mac' : 'Dispositivo'
  const con = /Edg\//.test(t) ? 'Edge' : /Firefox\//.test(t) ? 'Firefox' : /Chrome\//.test(t) ? 'Chrome' : /Safari\//.test(t) ? 'Safari' : ''
  return donde + (con && `, ${con}`)
}
function Dispositivos() {
  const { conexion } = usarEstado()
  const [l, setL] = useState<Dispositivo[] | null>(null)
  const [error, setError] = useState('')
  const [seguro, setSeguro] = useState('')
  const mirar = () => api.rpc<Dispositivo[]>('dispositivos').then((x) => { setL(x); setError('') }, (x) => setError(mensaje(x)))
  useEffect(() => { void mirar() }, [conexion]) // al volver internet, se fija de nuevo
  const cerrar = async (d: Dispositivo) => {
    if (seguro !== d.id) return setSeguro(d.id)
    try { await api.rpc('cerrar_dispositivo', { p_id: d.id }); await mirar(); avisar('Sesión cerrada en ese dispositivo') } catch (x) { avisar(mensaje(x), { error: true }) }
  }
  return (
    <section class="tarjeta">
      <h2>Dispositivos con la sesión abierta</h2>
      <p class="gris">Si se pierde un celular, cerrá su sesión acá: deja de entrar en el momento. Después cambiá la contraseña de esa cuenta.</p>
      {error && <p class="error">{error}</p>}
      {l?.map((d) => <div class="li fila sp" key={d.id}><span class="crece"><b>{d.quien}</b>, {aparato(d.navegador)}<br /><span class="gris chico">{d.es_este ? 'Es este dispositivo' : `Último uso: ${cuando(d.ultimo_uso)}`}</span></span>
        {!d.es_este && <button class="b s r" onClick={() => void cerrar(d)}>{seguro === d.id ? 'Sí, cerrar' : 'Cerrar sesión'}</button>}</div>)}
    </section>
  )
}

function DosPasos() {
  const { conexion } = usarEstado()
  const [f, setF] = useState<api.Factor[] | null>(null)
  const [alta, setAlta] = useState<{ id: string; qr: string; secreto: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [seguro, setSeguro] = useState(false)
  const mirar = () => api.factores().then((x) => { setF(x.filter((y) => y.status === 'verified')); setError('') }, (x) => setError(mensaje(x)))
  useEffect(() => { void mirar() }, [conexion]) // al volver internet, se fija de nuevo
  const hacer = (p: Promise<unknown>) => { setError(''); return p.catch((x) => setError(mensaje(x))) }
  const activo = f?.[0]
  return (
    <section class="tarjeta col">
      <h2>Verificación en dos pasos</h2>
      {activo ? <>
        <p class="bien"><b>Está activada en tu cuenta.</b></p>
        <button class="b r izq" onClick={() => { if (!seguro) return setSeguro(true); void hacer(api.quitarDosPasos(activo.id).then(() => { setSeguro(false); return mirar() })) }}>{seguro ? 'Sí, desactivar' : 'Desactivar'}</button>
      </> : alta ? <>
        <p>Escaneá este código con Google Authenticator u otra aplicación parecida.</p>
        <img class="qr" src={alta.qr} alt="Código QR para la aplicación de verificación" />
        <p class="chico">Si no podés escanearlo, escribí esta clave en la aplicación: <code>{alta.secreto}</code></p>
        <label>Código de 6 números<input inputMode="numeric" autocomplete="one-time-code" value={codigo} maxLength={7} onInput={(x) => setCodigo(x.currentTarget.value)} /></label>
        <button class="b p izq" onClick={() => void hacer(api.terminarDosPasos(alta.id, codigo).then(() => { setAlta(null); setCodigo(''); avisar('Verificación en dos pasos activada'); return mirar() }))}>Activar</button>
      </> : f && <>
        <p>Además de la contraseña, pide un código del celular. Así, aunque alguien averigüe la contraseña, no puede entrar.</p>
        <button class="b izq" onClick={() => void hacer(api.empezarDosPasos().then(setAlta))}>Activar</button>
      </>}
      {error && <p class="error" role="alert">{error}</p>}
    </section>
  )
}

function Salir() {
  const e = usarEstado()
  const [quedan, setQuedan] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const salir = async (perder: boolean) => {
    setOcupado(true)
    try { if (await cerrarSesion(perder) === 'quedan_pendientes') setQuedan(true) } catch (x) { avisar((x as Error).message, { error: true }) }
    setOcupado(false)
  }
  return (
    <section class="tarjeta col">
      <h2>Cerrar sesión</h2>
      <p>Al salir se borra de este dispositivo todo lo guardado.</p>
      {quedan && e.cola.length > 0 ? <>
        <p class="error" role="alert"><b>{e.cola.length === 1 ? 'Queda 1 cambio sin subir.' : `Quedan ${e.cola.length} cambios sin subir.`}</b> Si salís ahora, se pierden. Conectate a internet y probá de nuevo.</p>
        <div class="fila"><button class="b p" disabled={ocupado} onClick={() => void salir(false)}>Probar de nuevo</button><button class="b r" disabled={ocupado} onClick={() => void salir(true)}>Salir y perderlos</button></div>
      </> : <button class="b izq" disabled={ocupado} onClick={() => void salir(false)}>{ocupado ? 'Subiendo lo pendiente…' : 'Cerrar sesión'}</button>}
    </section>
  )
}
