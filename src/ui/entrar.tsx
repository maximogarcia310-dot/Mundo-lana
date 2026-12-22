import { useState } from 'preact/hooks'
import { entrar, ErrorRed, type Ingreso } from '../datos/api.ts'
import { alEntrar, usarEstado } from '../estado.ts'

export function Entrar() {
  const e = usarEstado()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [codigo, setCodigo] = useState('')
  const [paso, setPaso] = useState<Extract<Ingreso, { listo: false }> | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const mandar = async (ev: Event) => {
    ev.preventDefault()
    setOcupado(true)
    setError('')
    try {
      if (paso) await paso.terminar(codigo)
      else {
        const r = await entrar(correo, clave)
        setClave('')
        if (!r.listo) { setPaso(r); return }
      }
      await alEntrar()
    } catch (x) {
      setError(x instanceof ErrorRed ? 'No hay internet. Para entrar la primera vez hace falta conexión.' : (x as Error).message)
    } finally { setOcupado(false) }
  }
  return (
    <main class="solo">
      <h1>Mundo Lana</h1>
      <form class="tarjeta col" onSubmit={mandar}>
        <h2>Entrar al sistema</h2>
        {e.motivo && <p class="nota">{e.motivo}{e.cola.length ? ' Lo que faltaba subir sigue guardado y se sube al entrar.' : ''}</p>}
        {paso ? (
          <label>Código de tu aplicación de verificación
            <input key="codigo" value={codigo} onInput={(x) => setCodigo(x.currentTarget.value)} inputMode="numeric" autocomplete="one-time-code" maxLength={7} required autofocus />
          </label>
        ) : (
          <>
            <label>Correo<input type="email" name="correo" value={correo} onInput={(x) => setCorreo(x.currentTarget.value)} autocomplete="username" required /></label>
            <label>Contraseña<input type="password" name="clave" value={clave} onInput={(x) => setClave(x.currentTarget.value)} autocomplete="current-password" required /></label>
          </>
        )}
        {error && <p class="error" role="alert">{error}</p>}
        <button class="b p" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  )
}
