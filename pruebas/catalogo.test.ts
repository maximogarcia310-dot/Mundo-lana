import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { consultar, preguntarTalleres, saludar } from '../src/catalogo/tienda.ts'

const texto = (u: string) => new URL(u).searchParams.get('text')

test('el mensaje lleva el hilado, el color y de dónde viene', () => {
  const u = consultar('Hilo de algodón', 'Lila')
  expect(u.startsWith('https://wa.me/5493541583422?text=')).toBe(true)
  expect(texto(u)).toBe('Hola, quería consultar por Hilo de algodón en color lila. (Vengo de la web)')
})
test('sin color elegido no inventa uno', () => {
  expect(texto(consultar('Piuma'))).toBe('Hola, quería consultar por Piuma. (Vengo de la web)')
})
test('un nombre con signos no rompe el enlace', () => {
  expect(texto(consultar('Lana & seda 50% #2', 'Té'))).toBe('Hola, quería consultar por Lana & seda 50% #2 en color té. (Vengo de la web)')
})
test('todos los mensajes avisan que vienen de la web', () => {
  for (const u of [saludar(), preguntarTalleres()]) expect(texto(u)).toMatch(/\(Vengo de la web\)$/)
})
test('los datos para Google y para compartir están escritos en la página', () => {
  const html = readFileSync('index.html', 'utf8')
  const d = JSON.parse(/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!)
  expect(d['@type']).toBe('LocalBusiness')
  expect(d.address.streetAddress).toBe('Maipú 98')
  expect(d.openingHoursSpecification).toHaveLength(3)
  for (const x of ['og:title', 'og:description', 'og:image', 'og:url']) expect(html).toContain(`property="${x}"`)
  expect(html).not.toContain('noindex')
  expect(readFileSync('sistema/index.html', 'utf8')).toContain('noindex')
})
