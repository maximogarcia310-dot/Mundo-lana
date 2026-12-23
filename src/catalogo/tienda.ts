// Datos públicos de la tienda y mensajes de WhatsApp del catálogo.
export const DIRECCION = 'Maipú 98, Villa Carlos Paz'
export const HORARIOS = ['Lunes a viernes de 9 a 13 y de 17 a 20', 'Sábados de 10 a 13']
export const MAPA = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Mundo Lana Hilados, Maipú 98, Villa Carlos Paz, Córdoba')
export const INSTAGRAM = 'https://www.instagram.com/mundolanahilados/'

const enlace = (texto: string) => `https://wa.me/5493541583422?text=${encodeURIComponent(`${texto} (Vengo de la web)`)}`

/** Sin color elegido no se inventa ninguno. */
export const consultar = (hilado: string, color = '') =>
  enlace(`Hola, quería consultar por ${hilado}${color ? ` en color ${color.toLowerCase()}` : ''}.`)
export const saludar = () => enlace('Hola, quería hacer una consulta.')
export const preguntarTalleres = () => enlace('Hola, quería consultar por los talleres.')
