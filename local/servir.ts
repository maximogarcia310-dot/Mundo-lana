// Levanta todo en esta computadora, con datos inventados:
//   npm run local            base de prueba + página en modo desarrollo
//   npm run local -- lista   base de prueba + página compilada, como va publicada
// Las cuentas y contraseñas salen por pantalla y cambian cada vez.
import { randomBytes } from 'node:crypto'
import { build, createServer, preview } from 'vite'
import { arrancar } from './base.ts'
import { comoAdmin, productos } from './ejemplo.ts'

const l = await arrancar({ puerto: 54321 })
const clave = randomBytes(9).toString('base64url')
const uid = await l.crearUsuario('negocio@ejemplo.com', clave, 'Negocio')
await l.crearUsuario('maximo@ejemplo.com', clave, 'Máximo')
await l.crearUsuario('ajeno@ejemplo.com', clave)
for (const p of productos(true)) await comoAdmin(l, uid, 'select guardar_producto($1)', [p])

process.env.VITE_SUPABASE_URL = l.url
process.env.VITE_SUPABASE_KEY = 'clave-publica-local'
if (process.argv.includes('lista')) {
  await build({ build: { outDir: 'dist-local', emptyOutDir: true }, logLevel: 'warn' })
  await preview({ build: { outDir: 'dist-local' }, preview: { port: 5173, strictPort: true, host: '127.0.0.1' } })
} else {
  await (await createServer({ server: { port: 5173, strictPort: true, host: '127.0.0.1' } })).listen()
}
console.log(`\nCatálogo: http://127.0.0.1:5173/Mundo-lana/`)
console.log(`Sistema:  http://127.0.0.1:5173/Mundo-lana/sistema/`)
console.log(`Entrá con negocio@ejemplo.com, contraseña de prueba: ${clave}`)
console.log('Cortá con Ctrl+C. Los datos de prueba se borran.')
const fin = () => void l.parar().finally(() => process.exit(0))
process.on('SIGINT', fin)
process.on('SIGTERM', fin)
