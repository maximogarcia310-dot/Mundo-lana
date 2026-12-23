import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/gabarito/wght.css'
import './estilos.css'
import { render } from 'preact'
import { App } from './app.tsx'
import { configurar } from './datos/api.ts'
import { avisar, iniciar } from './estado.ts'

// Otra página no puede mostrar el sistema adentro de un marco para robar toques.
if (window.top !== window.self) throw new Error('No se puede abrir dentro de otra página')

configurar(import.meta.env.VITE_SUPABASE_URL ?? '', import.meta.env.VITE_SUPABASE_KEY ?? '')
// Primero se lee lo guardado, después se dibuja: así no parpadea la pantalla de ingreso.
iniciar().catch(() => avisar('Este navegador no deja guardar datos. Probá con Chrome o Edge, sin modo incógnito.', { error: true }))
  .finally(() => render(<App />, document.getElementById('app')!))

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL + 'sistema/' }).then((r) => {
    const ofrecer = () => { if (r.waiting && navigator.serviceWorker.controller) dispatchEvent(new CustomEvent('version-nueva', { detail: r.waiting })) }
    ofrecer()
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', ofrecer))
  }).catch(() => {})
}
