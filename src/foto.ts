// Achica la foto en el navegador antes de subirla: hasta 1200 px y unos 150 KB.
// Al dibujarla de nuevo también se pierden los datos ocultos, como el lugar donde se sacó.
const LIMITE = 150_000

export async function achicar(archivo: Blob): Promise<Blob> {
  let img: ImageBitmap
  try { img = await createImageBitmap(archivo) } catch { throw new Error('No se puede leer esa foto. Probá con otra, en JPG o PNG.') }
  let lado = Math.min(1200, Math.max(img.width, img.height))
  let ultima: Blob | null = null
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const escala = lado / Math.max(img.width, img.height)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.width * escala))
    c.height = Math.max(1, Math.round(img.height * escala))
    const x = c.getContext('2d')!
    x.fillStyle = '#fff'
    x.fillRect(0, 0, c.width, c.height)
    x.drawImage(img, 0, 0, c.width, c.height)
    const calidad = 0.82 - (vuelta % 3) * 0.14
    const hacer = (tipo: string) => new Promise<Blob | null>((ok) => c.toBlob(ok, tipo, calidad))
    let b = await hacer('image/webp')
    if (b?.type !== 'image/webp') b = await hacer('image/jpeg') // Safari no sabe escribir WebP
    if (b) ultima = b
    if (b && b.size <= LIMITE) break
    if (vuelta % 3 === 2) lado = Math.round(lado * 0.8)
  }
  img.close()
  if (!ultima) throw new Error('No se pudo achicar la foto.')
  return ultima
}
