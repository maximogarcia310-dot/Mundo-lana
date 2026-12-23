import { useEffect, useState } from 'preact/hooks'
import { salidasDe, ventasDe } from '../datos/sincro.ts'
import { ahoraLocal, corto, diasEntre, hoy, largo, sumarDias } from '../dominio/fechas.ts'
import { plata } from '../dominio/texto.ts'
import { enFrase, MEDIOS, nombreDe, SALIDAS, type Salida, type Venta } from '../dominio/tipos.ts'
import { describir, suma } from '../dominio/venta.ts'
import { eliminar, usarEstado } from '../estado.ts'

const TURNO = { mañana: 'mañana', tarde: 'tarde', sin_anotar: 'turno sin anotar' }

export function Inicio() {
  const e = usarEstado()
  const h = hoy()
  const [elegido, setElegido] = useState<string | null>(null)
  const [otro, setOtro] = useState<{ fecha: string; ventas: Venta[]; salidas: Salida[] } | 'error' | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const dia = elegido ?? h
  const esHoy = dia === h

  // Los días anteriores se piden a la base y no quedan guardados en el dispositivo.
  useEffect(() => {
    if (esHoy) return
    let sigue = true
    setOtro(null)
    Promise.all([ventasDe(dia), salidasDe(dia)]).then(([ventas, salidas]) => sigue && setOtro({ fecha: dia, ventas, salidas }), () => sigue && setOtro('error'))
    return () => { sigue = false }
  }, [dia, esHoy, vuelta])

  const datos = esHoy ? { ventas: e.ventas.filter((v) => v.fecha === h), salidas: e.salidas.filter((s) => s.fecha === h) }
    : otro && otro !== 'error' && otro.fecha === dia ? otro : null
  const ventas = [...(datos?.ventas ?? [])].sort((a, b) => (b.fecha_hora ?? '').localeCompare(a.fecha_hora ?? ''))
  const total = suma(ventas, (v) => v.total)
  const gastos = suma(datos?.salidas ?? [], (s) => s.monto)
  const enCola = new Set(e.cola.flatMap((p) => p.ids))
  const pideCopia = e.bajado > 0 && (!e.extras.copia || diasEntre(ahoraLocal(new Date(e.extras.copia)).fecha, h) >= 7)
  const del = esHoy ? 'de hoy' : `del ${corto(dia)}`

  return (
    <>
      <div class="fila sp">
        <h1>{largo(dia)}</h1>
        <div class="fila">
          <button class="b" onClick={() => setElegido(sumarDias(dia, -1))} aria-label="Día anterior">‹</button>
          <button class="b" onClick={() => setElegido(sumarDias(dia, 1) === h ? null : sumarDias(dia, 1))} disabled={esHoy} aria-label="Día siguiente">›</button>
          {!esHoy && <button class="b" onClick={() => setElegido(null)}>Hoy</button>}
          <a class="b" href="#salidas">Anotar salida</a>
          <a class="b p" href="#venta">Nueva venta</a>
        </div>
      </div>
      {pideCopia && <div class="franja"><span>{e.extras.copia ? 'Pasó una semana desde la última copia completa.' : 'Todavía no bajaste ninguna copia completa.'}</span><a class="b s" href="#ajustes">Bajar copia</a></div>}
      {!datos ? <p class="tarjeta">{otro === 'error' ? 'Para ver otros días hace falta internet.' : 'Buscando…'}</p> : <>
        <section class="tarjeta lila resumen">
          <div><b>{esHoy ? 'Vendido hoy' : 'Vendido'}</b><div class="grande">{plata(total)}</div></div>
          {([['Mañana', suma(ventas.filter((v) => v.turno === 'mañana'), (v) => v.total)], ['Tarde', suma(ventas.filter((v) => v.turno === 'tarde'), (v) => v.total)],
            ...(ventas.some((v) => v.turno === 'sin_anotar') ? [['Sin anotar', suma(ventas.filter((v) => v.turno === 'sin_anotar'), (v) => v.total)]] : []),
            ['Salidas', -gastos], ['Queda', total - gastos]] as [string, number][]).map(([n, x]) => <div key={n}>{n}<div class="num">{plata(x)}</div></div>)}
        </section>
        <section class="medios">
          {MEDIOS.map(([m, n]) => <div class="tarjeta" key={m}><span class="gris">{n}</span><div class="num">{plata(suma(ventas, (v) => suma(v.pagos.filter((p) => p.medio === m), (p) => p.monto)))}</div></div>)}
        </section>
        <section class="tarjeta">
          <h2>Ventas {del}</h2>
          {!ventas.length && <p class="gris">Todavía no hay ventas.</p>}
          {ventas.map((v) => (
            <div class="li fila sp" key={v.id}>
              <div class="crece">
                <b>{v.origen === 'excel' ? 'Venta del Excel, sin detalle' : v.renglones.map((r, i) => <div key={i}>{describir(r)}</div>)}</b>
                <div class="gris chico">
                  {v.fecha_hora ? ahoraLocal(new Date(v.fecha_hora)).hora + ', ' : ''}{TURNO[v.turno]}, {v.pagos.map((p) => enFrase(p.medio) + (v.pagos.length > 1 ? ' ' + plata(p.monto) : '')).join(' y ')}{v.descuento ? `, descuento de ${plata(v.descuento)}` : ''}
                  {enCola.has(v.id) && <b class="falta"> · falta subir</b>}
                </div>
              </div>
              <span class="num">{plata(v.total)}</span>
              {v.origen === 'sistema' && <button class="b s r" onClick={() => void eliminar('ventas', v.id, `Venta de ${plata(v.total)}`, () => setVuelta((n) => n + 1))}>Eliminar</button>}
            </div>
          ))}
        </section>
        {datos.salidas.length > 0 && <section class="tarjeta"><h2>Salidas {del}</h2>
          {datos.salidas.map((s) => <div class="li fila sp" key={s.id}><span><b>{nombreDe(SALIDAS, s.tipo)}</b>{s.detalle ? ', ' + s.detalle : ''}</span><span class="num">{plata(s.monto)}</span></div>)}
        </section>}
      </>}
    </>
  )
}
