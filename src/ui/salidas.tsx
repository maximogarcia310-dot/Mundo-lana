import { useState } from 'preact/hooks'
import { corto, hoy, MESES } from '../dominio/fechas.ts'
import { numero, plata } from '../dominio/texto.ts'
import { enFrase, MEDIOS, nombreDe, SALIDAS, type Medio, type Salida } from '../dominio/tipos.ts'
import { suma } from '../dominio/venta.ts'
import { avisar, eliminar, guardar, usarEstado } from '../estado.ts'

export function Salidas() {
  const e = usarEstado()
  const h = hoy()
  const [tipo, setTipo] = useState('')
  const [monto, setMonto] = useState(0)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const [detalle, setDetalle] = useState('')
  const [fecha, setFecha] = useState('')

  const mandar = async (ev: Event) => {
    ev.preventDefault()
    if (!tipo || !monto) return avisar('Falta el tipo o el monto', { error: true })
    const s: Salida = { id: crypto.randomUUID(), fecha: fecha || h, tipo, monto, medio, detalle: detalle.trim() }
    try {
      await guardar('salidas', s, { fn: 'guardar_salida', args: { s } })
      avisar(`Salida guardada: ${plata(monto)}`, { deshacer: () => void eliminar('salidas', s.id, 'Salida') })
      setTipo(''); setMonto(0); setDetalle(''); setFecha('')
    } catch { avisar('No se pudo guardar en este dispositivo.', { error: true }) }
  }
  const mes = e.salidas.filter((s) => s.fecha.slice(0, 7) === h.slice(0, 7))
  const grupos = SALIDAS.map(([t, n]) => ({ n, v: suma(mes.filter((s) => s.tipo === t), (s) => s.monto) })).filter((x) => x.v).sort((a, b) => b.v - a.v)
  const ultimas = [...e.salidas].sort((a, b) => b.fecha.localeCompare(a.fecha))
  return (
    <>
      <h1>Salidas</h1>
      <div class="dos">
        <form class="tarjeta col" onSubmit={mandar}>
          <h2>Anotar una salida</h2>
          <label>Tipo<select value={tipo} onChange={(x) => setTipo(x.currentTarget.value)}><option value="">Elegí el tipo</option>{SALIDAS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>Monto<input inputMode="numeric" value={monto ? monto.toLocaleString('es-AR') : ''} placeholder="Por ejemplo: 8.000" onInput={(x) => setMonto(numero(x.currentTarget.value))} /></label>
          <label>Con qué se pagó<select value={medio} onChange={(x) => setMedio(x.currentTarget.value as Medio)}>{MEDIOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>Fecha<input type="date" value={fecha || h} max={h} onInput={(x) => setFecha(x.currentTarget.value)} /></label>
          <label>Detalle (opcional)<input value={detalle} maxLength={300} onInput={(x) => setDetalle(x.currentTarget.value)} /></label>
          <button class="b p">Guardar salida</button>
        </form>
        <section class="tarjeta">
          <h2>En qué se fue la plata en {MESES[Number(h.slice(5, 7)) - 1]}</h2>
          {!grupos.length && <p class="gris">Todavía no hay salidas este mes.</p>}
          {grupos.map((g) => <div class="li" key={g.n}><div class="fila sp"><b>{g.n}</b><span class="num">{plata(g.v)}</span></div><div class="barra"><i style={{ width: `${(g.v / grupos[0]!.v) * 100}%` }} /></div></div>)}
          {grupos.length > 0 && <div class="li fila sp"><b>Total</b><span class="num">{plata(suma(grupos, (g) => g.v))}</span></div>}
        </section>
      </div>
      {ultimas.length > 0 && <section class="tarjeta">
        <h2>Últimas salidas</h2>
        {ultimas.map((s) => (
          <div class="li fila sp" key={s.id}>
            <span class="crece"><b>{nombreDe(SALIDAS, s.tipo)}</b>{s.detalle ? ', ' + s.detalle : ''}<br /><span class="gris chico">{corto(s.fecha)}, {enFrase(s.medio)}</span></span>
            <span class="num">{plata(s.monto)}</span>
            <button class="b s r" onClick={() => void eliminar('salidas', s.id, nombreDe(SALIDAS, s.tipo))}>Eliminar</button>
          </div>
        ))}
      </section>}
    </>
  )
}
