// Prueba la aplicación compilada en un Edge o Chrome de verdad, con la base local.
//   npm run navegador
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { arrancar } from '../local/base.ts'
import { comoAdmin, productos } from '../local/ejemplo.ts'
import { armarExcel, historialInventado, TITULOS } from './excel_de_prueba.ts'

const navegador = [process.env.NAVEGADOR, `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
  `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, '/usr/bin/google-chrome', '/usr/bin/chromium'].find((x) => x && existsSync(x))
if (!navegador) throw new Error('No encuentro Edge ni Chrome')

const l = await arrancar()
const [correo, clave] = ['negocio@ejemplo.com', randomUUID()]
const uid = await l.crearUsuario(correo, clave, 'Negocio')
for (const p of productos(true)) await comoAdmin(l, uid, 'select guardar_producto($1)', [p])
process.env.VITE_SUPABASE_URL = l.url
process.env.VITE_SUPABASE_KEY = 'clave-publica-local'
const carpeta = mkdtempSync(join(tmpdir(), 'mundolana-nav-'))
const sitio = join(carpeta, 'sitio')
await build({ build: { outDir: sitio, emptyOutDir: true }, logLevel: 'error' })
let servidor = await preview({ build: { outDir: sitio }, preview: { port: 0, host: '127.0.0.1' } })
const direccion = servidor.resolvedUrls!.local[0]!

const proceso = spawn(navegador, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(carpeta, 'perfil')}`, '--no-first-run', '--window-size=1366,650', 'about:blank'], { stdio: 'ignore' })
const archivoPuerto = join(carpeta, 'perfil', 'DevToolsActivePort')
for (let i = 0; !existsSync(archivoPuerto); i++) { if (i > 150) throw new Error('El navegador no abrió'); await new Promise((r) => setTimeout(r, 100)) }
await new Promise((r) => setTimeout(r, 200))
const puerto = readFileSync(archivoPuerto, 'utf8').split('\n')[0]
const pestana = (await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()).find((x: any) => x.type === 'page')
const ws = new WebSocket(pestana.webSocketDebuggerUrl)
await new Promise((r) => { ws.onopen = r })
let n = 0
const espera = new Map<number, (x: any) => void>()
const errores: string[] = []
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data))
  if (m.id) espera.get(m.id)?.(m)
  else if (m.method === 'Runtime.exceptionThrown') errores.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
  else if (m.method === 'Log.entryAdded' && /Content Security Policy/.test(m.params.entry.text)) errores.push(m.params.entry.text)
}
const registro: string[] = []
ws.addEventListener('message', (e) => { const m = JSON.parse(String(e.data)); if (m.method === 'Log.entryAdded') registro.push(m.params.entry.text + ' ' + (m.params.entry.url ?? '')) })
const cdp = (method: string, params: object = {}) => new Promise<any>((ok, mal) => {
  const id = ++n
  espera.set(id, (m) => { espera.delete(id); m.error ? mal(new Error(m.error.message)) : ok(m.result) })
  ws.send(JSON.stringify({ id, method, params }))
})
const js = async <T = any>(codigo: string): Promise<T> => {
  const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${codigo} })()`, awaitPromise: true, returnByValue: true, userGesture: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'error en la página')
  return r.result.value
}
const hasta = async (que: string, condicion: string, ms = 10000) => {
  const fin = Date.now() + ms
  while (!(await js(`return Boolean(${condicion})`).catch(() => false))) {
    if (Date.now() > fin) throw new Error(`No pasó: ${que}. En pantalla: ${await js('return document.body.innerText.slice(0, 400)').catch(() => '?')}`)
    await new Promise((r) => setTimeout(r, 40))
  }
}
const hay = (t: string) => `document.body.innerText.includes(${JSON.stringify(t)})`
const tocar = async (t: string) => {
  const b = `[...document.querySelectorAll('button,.menu a')].find((b) => b.innerText.trim().startsWith(${JSON.stringify(t)}) && !b.disabled)`
  await hasta(`botón ${t}`, b)
  await js(`${b}.click()`)
  await new Promise((r) => setTimeout(r, 30))
}
const escribir = (sel: string, valor: string) => js(`const i = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(valor)}); i.dispatchEvent(new Event('input', { bubbles: true }))`)
const internet = (si: boolean) => cdp('Network.emulateNetworkConditions', { offline: !si, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
const ventas = async () => (await l.db.query("select count(*)::int c from ventas where origen = 'sistema' and eliminado_en is null")).rows[0].c
const afirmar = (bien: boolean, que: string) => { if (!bien) throw new Error('Falló: ' + que) }
const ok = (t: string) => console.log('  bien  ' + t)

const vender = async () => {
  await tocar('Nueva venta')
  await tocar('Cordones'); await tocar('Crudo'); await escribir('.gramos', '200')
  await escribir('input[type=search]', 'algodon'); await tocar('Hilo de algodón'); await tocar('Madeja'); await tocar('Lila')
  await escribir('input[type=search]', 'nevi'); await tocar('Neviland'); await tocar('Rojo')
  await tocar('Pagó con más de un medio'); await escribir('.partes input', '10000')
  await hasta('cuánto falta', hay('QR $8.000'))
  const antes = await js('return document.documentElement.scrollHeight')
  await tocar('QR')
  await hasta('pago completo', hay('El pago está completo'))
  const alto = await js('return [document.documentElement.scrollHeight, innerHeight]')
  console.log(`  alto: ${antes} al dividir el pago, ${alto[0]} al completarlo, de ${alto[1]}`)
  alto[0] = Math.max(alto[0], antes)
  await tocar('Guardar venta')
  await hasta('venta guardada', hay('Venta guardada: $18.000'))
  return alto as [number, number]
}

let salida = 0
try {
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Network.enable'); await cdp('Page.enable')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 650, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.navigate', { url: direccion + 'sistema/' })
  await hasta('pantalla de ingreso', hay('Entrar al sistema'))
  await escribir('input[type=email]', correo); await escribir('input[type=password]', clave); await tocar('Entrar')
  await hasta('Inicio', hay('Vendido hoy'))
  await js('await navigator.serviceWorker.ready')
  ok('entra con usuario y contraseña')

  const [alto, visible] = await vender()
  afirmar(alto <= visible, `Nueva venta no entra en 1366 x 768 (${alto} de ${visible})`)
  await hasta('subida', hay('Venta guardada'))
  for (let i = 0; (await ventas()) !== 1; i++) { afirmar(i < 50, 'la venta no llegó a la base'); await new Promise((r) => setTimeout(r, 100)) }
  ok('vende tres hilados con dos medios de pago y entra sin bajar en 1366 x 768')

  // Corte de verdad: sin red en la página y con el sitio apagado.
  await internet(false)
  await servidor.close()
  await cdp('Page.reload')
  await hasta('abre sin internet', hay('Qué se lleva'))
  await new Promise((r) => setTimeout(r, 300))
  const ms = await js("return Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1)")
  ok(`abre sin internet, con lo guardado (${ms} ms en esta computadora)`)
  await vender(); await vender()
  // Carga rápida sin internet: los productos y su venta suben en orden.
  await tocar('Nueva venta')
  await escribir('input[type=search]', 'mohair de prueba'); await tocar('Cargar “mohair de prueba”')
  await tocar('Ovillo'); await hasta('gramos', "document.querySelector('[name=gramos]')")
  await escribir('[name=gramos]', '50'); await escribir('[name=precio]', '80000')
  await hasta('calcula el precio', hay('$4.000'))
  if (process.env.CAPTURA) writeFileSync(process.env.CAPTURA.replace('.png', '-rapido.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const [a1, v1] = await js('return [document.documentElement.scrollHeight, innerHeight]')
  console.log(`  alto con carga rápida y el aviso de sin internet: ${a1} de ${v1}`)
  await tocar('Cargar y anotar en la venta'); await tocar('Verde')
  await hasta('anotado en la venta', hay('Mohair de prueba verde'))
  await escribir('input[type=search]', 'alfiler de prueba'); await tocar('Cargar “alfiler de prueba”')
  await tocar('Por unidad'); await escribir('[name=precio]', '500'); await tocar('Cargar y anotar en la venta')
  await hasta('no pregunta el color', hay('Por unidad, $500 cada una'))
  await tocar('Crédito'); await tocar('Guardar venta')
  await hasta('venta con productos nuevos', hay('Venta guardada: $4.500'))
  await cdp('Page.reload')
  await tocar('Inicio')
  await hasta('cuatro ventas a la vista', hay('$58.500'))
  await hasta('aviso', hay('Faltan subir 5 cambios'))
  afirmar(await ventas() === 1, 'subió algo sin internet')
  ok('carga dos productos desde la venta, sin internet')
  ok('vende sin internet varias veces, y siguen ahí al cerrar y abrir')
  await tocar('Ajustes'); await tocar('Cerrar sesión')
  await hasta('no deja salir', hay('Quedan 5 cambios sin subir'))
  ok('no deja cerrar sesión con ventas sin subir')

  await internet(true)
  await js("dispatchEvent(new Event('online'))")
  await hasta('se sube solo', `!${hay('Sin internet')}`)
  for (let i = 0; (await ventas()) !== 4; i++) { afirmar(i < 50, 'no subieron las ventas'); await new Promise((r) => setTimeout(r, 100)) }
  await new Promise((r) => setTimeout(r, 600))
  afirmar(await ventas() === 4, 'se duplicaron ventas')
  const nuevos = (await l.db.query("select p.nombre, p.sin_color, x.tipo, x.gramos, x.precio_kilo, (select count(*)::int from venta_renglones r where r.producto_id = p.id) v from productos p join presentaciones x on x.producto_id = p.id where p.nombre like '%de prueba' order by 1")).rows.map((x) => Object.values(x))
  afirmar(JSON.stringify(nuevos) === JSON.stringify([['Alfiler de prueba', true, 'unidad', null, 500, 1], ['Mohair de prueba', false, 'ovillo', 50, 80000, 1]]), 'los productos nuevos quedaron mal: ' + JSON.stringify(nuevos))
  ok('al volver internet las sube solas, una sola vez')

  servidor = await preview({ build: { outDir: sitio }, preview: { port: Number(new URL(direccion).port), strictPort: true, host: '127.0.0.1' } })
  await tocar('Nueva venta')
  await escribir('input[type=search]', 'aguja'); await tocar('Agujas de ejemplo')
  await hasta('por unidad', hay('Por unidad, $1.500 cada una'))
  await tocar('+')
  await escribir('input[type=search]', 'nevi'); await tocar('Neviland'); await tocar('Rojo')
  await hasta('avisa el precio con descuento', hay('En efectivo o transferencia: $8.100'))
  await tocar('Débito')
  await hasta('débito sin descuento', `document.querySelector('.total .grande').innerText === '$9.000'`)
  await tocar('Efectivo')
  await hasta('efectivo con descuento', `document.querySelector('.total .grande').innerText === '$8.100'`)
  await tocar('Sacar')
  await hasta('sin descuento', `document.querySelector('.total .grande').innerText === '$9.000'`)
  await tocar('Hacer el 10%')
  await tocar('Pagó con más de un medio'); await escribir('.partes input', '4000')
  await hasta('lo que falta según el medio', `${hay('Transferencia $4.100')} && ${hay('QR $5.000')}`)
  // CAPTURA=ruta.png guarda la pantalla, con datos inventados.
  if (process.env.CAPTURA) writeFileSync(process.env.CAPTURA, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const [a2, v2] = await js('return [document.documentElement.scrollHeight, innerHeight]')
  afirmar(a2 <= v2, `Nueva venta con descuento no entra en 1366 x 768 (${a2} de ${v2})`)
  await tocar('Transferencia')
  await hasta('completo', hay('El pago está completo'))
  await tocar('Guardar venta')
  await hasta('guardada con descuento', hay('Venta guardada: $8.100'))
  const conDescuento = async () => (await l.db.query("select total, descuento from ventas where descuento > 0")).rows
  for (let i = 0; !(await conDescuento()).length; i++) { afirmar(i < 50, 'la venta con descuento no llegó'); await new Promise((r) => setTimeout(r, 100)) }
  afirmar(JSON.stringify(await conDescuento()) === '[{"total":8100,"descuento":900}]', 'el descuento quedó mal guardado')
  ok('vende por unidad y hace el 10% solo con efectivo o transferencia')
  await tocar('Productos')
  await js("document.querySelector('details').open = true")
  await escribir('details input', 'Turquesa'); await tocar('Sumar color')
  await hasta('color sumado', hay('Turquesa ✕'))
  await tocar('Nueva venta'); await escribir('input[type=search]', 'piuma'); await tocar('Piuma')
  await tocar('Turquesa')
  await hasta('el color nuevo sirve para cualquiera', hay('Piuma turquesa'))
  await tocar('Quitar')
  ok('un color nuevo aparece en todos los productos')
  await tocar('Ajustes')

  const { filas, total } = historialInventado(1547)
  const excel = Buffer.from(armarExcel([TITULOS, ...filas])).toString('base64')
  await hasta('importación', "document.querySelector('input[accept=\".xlsx\"]')")
  await js(`const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(${JSON.stringify(excel)}), (c) => c.charCodeAt(0))], 'historial.xlsx')); const i = document.querySelector('input[accept=".xlsx"]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true }))`)
  await tocar('Importar 1.547 ventas')
  await hasta('importado', hay('Ya está importado: 1.547 ventas'), 20000)
  const q = (await l.db.query("select count(*)::int c, sum(total)::int t from ventas where origen = 'excel'")).rows[0]
  afirmar(q.c === 1547 && q.t === total, 'el total importado no coincide')
  ok('importa 1.547 ventas inventadas desde un Excel y muestra el total')

  // El catálogo, en un celular y con la sesión del sistema abierta en el mismo dispositivo.
  const subida = randomUUID() + '.webp'
  await l.db.query("update productos set foto = $1 where nombre = 'Piuma'", [subida]) // no existe: tiene que aparecer el ovillo
  const pedidos: { url: string; cab: Record<string, string>; id: string }[] = []
  const oir = (e: MessageEvent) => { const m = JSON.parse(String(e.data)); if (m.method === 'Network.requestWillBeSent') pedidos.push({ url: m.params.request.url, cab: m.params.request.headers, id: m.params.requestId }) }
  ws.addEventListener('message', oir)
  const foto = async (nombre: string) => { if (process.env.CAPTURA) writeFileSync(process.env.CAPTURA.replace('.png', `-catalogo-${nombre}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64')) }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 2, mobile: true })
  await cdp('Page.navigate', { url: direccion })
  await hasta('catálogo', `${hay('Nuestros hilados')} && document.querySelectorAll('.hilado').length === 47`)
  await foto('celular')
  const chico = await js(`return [...document.querySelectorAll('.catalogo *')].filter((x) => x.innerText && !x.children.length && parseFloat(getComputedStyle(x).fontSize) < 17).length
    + [...document.querySelectorAll('.catalogo a, .catalogo button, .catalogo input')].filter((x) => x.getBoundingClientRect().height < 44).length`)
  afirmar(chico === 0, `hay ${chico} textos o botones chicos en el catálogo`)
  afirmar(await js('return document.documentElement.scrollWidth <= innerWidth'), 'el catálogo se corre para el costado en el celular')
  await escribir('input[type=search]', 'ALGODON')
  await hasta('busca sin acentos', "document.querySelectorAll('.hilado').length === 1")
  await escribir('input[type=search]', 'mohair turquesa')
  await hasta('ofrece preguntar', hay('No encontramos “mohair turquesa”'))
  await escribir('input[type=search]', '')
  await hasta('vuelven todos', "document.querySelectorAll('.hilado').length === 47")
  await js("const a = [...document.querySelectorAll('.hilado')].find((x) => x.innerText.includes('Totora')); a.scrollIntoView(); a.click()")
  await hasta('detalle', hay('Tocá el color que te gusta'))
  const enlaceWa = () => js("return new URL(document.querySelector('.consulta a').href).searchParams.get('text')")
  afirmar(await enlaceWa() === 'Hola, quería consultar por Totora. (Vengo de la web)', 'mensaje sin color')
  await tocar('Lila'); await hasta('color elegido', hay('Color elegido: Lila'))
  afirmar(await enlaceWa() === 'Hola, quería consultar por Totora en color lila. (Vengo de la web)', 'mensaje con color')
  afirmar(await js("const r = document.querySelector('.consulta a').getBoundingClientRect(); return scrollY === 0 && r.bottom <= innerHeight"), 'el botón de WhatsApp no está a la vista')
  await foto('detalle')
  await js('history.back()')
  await hasta('vuelve a donde estaba', "scrollY > 1000 && document.activeElement.innerText.includes('Totora')")
  await js("[...document.querySelectorAll('.hilado')].find((x) => x.innerText.includes('Agujas de ejemplo')).click()")
  await hasta('sin colores', `${hay('Agujas de ejemplo')} && ${hay('Volver a los hilados')} && !${hay('Tocá el color')}`)
  await js("location.hash = 'no-existe'")
  await hasta('un hilado que no está', hay('No encontramos ese hilado'))
  await js("[...document.querySelectorAll('.novedad')][0].scrollIntoView()")
  await hasta('foto rota con ovillo', "document.querySelector('.novedad svg')")
  const contenido = await js('return document.documentElement.outerHTML')
  afirmar(!/precio|agotado|gramos|\$\s?\d/i.test(contenido), 'el catálogo muestra precios, gramos o "agotado"')
  const aLaBase = pedidos.filter((p) => p.url.startsWith(l.url))
  afirmar(aLaBase.length > 0 && aLaBase.every((p) => p.url.includes('/rest/v1/catalogo?') || p.url.includes('/object/public/catalogo/')), 'el catálogo pidió otra cosa a la base: ' + aLaBase.map((p) => p.url))
  afirmar(aLaBase.every((p) => !Object.keys(p.cab).some((c) => c.toLowerCase() === 'authorization')), 'el catálogo mandó la sesión')
  afirmar(pedidos.every((p) => p.url.startsWith(direccion) || p.url.startsWith(l.url) || p.url.startsWith('data:')), 'el catálogo llamó a otro sitio')
  const crudo = (await cdp('Network.getResponseBody', { requestId: aLaBase.find((p) => p.url.includes('/rest/v1/catalogo?'))!.id })).body as string
  afirmar(crudo.includes('Totora') && !/precio|gramos/i.test(crudo), 'la respuesta trae precios o gramos')
  afirmar(!pedidos.some((p) => /assets\/(sistema|ajustes|productos|salidas|excel)-/.test(p.url)), 'el catálogo baja código del sistema')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await cdp('Page.navigate', { url: direccion + '?compu' })
  await hasta('en la computadora', "document.querySelectorAll('.hilado').length === 47")
  await foto('compu')
  await js("document.querySelector('.novedad').click()"); await tocar('Mostaza'); await foto('compu-detalle')
  ok('catálogo: busca, elige color, arma el WhatsApp y vuelve al mismo lugar, sin precios ni sesión')
  await l.db.query('alter view catalogo rename to catalogo_x')
  await cdp('Page.navigate', { url: direccion + '?caida' })
  await hasta('avisa si la base no responde', `${hay('No pudimos mostrar los hilados')} && ${hay('Maipú 98')}`)
  await l.db.query('alter view catalogo_x rename to catalogo')
  await tocar('Probar de nuevo')
  await hasta('se recupera', "document.querySelectorAll('.hilado').length === 47")
  ok('catálogo: si la base no responde, avisa y deja la dirección y WhatsApp')
  ws.removeEventListener('message', oir)

  await cdp('Page.navigate', { url: direccion + 'sistema/#ajustes' })
  await tocar('Cerrar sesión')
  await hasta('salió', hay('Entrar al sistema'))
  const restos = await js(`const b = await indexedDB.databases(); let filas = 0
    for (const x of b) { const db = await new Promise((ok) => { const r = indexedDB.open(x.name); r.onsuccess = () => ok(r.result) }); for (const t of db.objectStoreNames) filas += await new Promise((ok) => { const r = db.transaction(t).objectStore(t).count(); r.onsuccess = () => ok(r.result) }) }
    return [filas, localStorage.length]`)
  afirmar(restos[0] === 0 && restos[1] === 0, `quedaron datos al salir: ${restos}`)
  ok('al cerrar sesión no queda nada guardado en la computadora')
  afirmar(errores.length === 0, 'errores en la página: ' + errores.join(' | '))
  ok('sin errores en la página')
  console.log('\nNAVEGADOR: todo bien')
} catch (e) {
  salida = 1
  console.log('\nNAVEGADOR: ' + (e as Error).message)
  console.log([...errores, ...registro.slice(-8)].join('\n'))
} finally {
  await cdp('Browser.close').catch(() => {})
  await new Promise((r) => { if (proceso.exitCode !== null) r(0); else { proceso.once('exit', r); setTimeout(r, 3000) } })
  await servidor.close().catch(() => {})
  await l.parar()
  try { rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { /* carpeta temporal */ }
}
process.exit(salida)
