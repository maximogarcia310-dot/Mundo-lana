// Guarda la aplicación para abrirla sin internet. Solo archivos del sitio:
// las respuestas de la base nunca pasan por acá ni quedan en esta memoria.
// Atiende solo a sistema/: el catálogo público siempre se baja de internet.
const NOMBRE = 'mundolana-__VERSION__'
const ARCHIVOS = __ARCHIVOS__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(NOMBRE).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith('mundolana-') && n !== NOMBRE) await caches.delete(n)
    await self.clients.claim()
  })())
})
self.addEventListener('message', (e) => { if (e.data === 'actualizar') self.skipWaiting() })
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(new URL('./', self.location.href).href)) return
  const buscado = e.request.mode === 'navigate' ? 'sistema/' : e.request
  e.respondWith(caches.open(NOMBRE).then((c) => c.match(buscado, { ignoreVary: true })).then((r) => r ?? fetch(e.request)))
})
