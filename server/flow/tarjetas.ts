import type { Page } from 'playwright-core'

/**
 * Las tarjetas de la galería de un proyecto de Flow, con una identidad que no cambia al recargar. Antes, la del pedido era
 * «la primera que cambia»; pero Flow carga tarde las miniaturas y las tarjetas viejas, y una de antes pasaba por la nueva.
 */
export type Tarjeta = { clave: string; indice: number; video: boolean; lista: boolean }

export async function tarjetas(page: Page): Promise<Tarjeta[]> {
  const todas = await page.locator('flow-tile-container').evaluateAll((lista) =>
    lista.slice(0, 100).map((d, indice) => {
      const texto = (d as HTMLElement).innerText
      const img = d.querySelector('img')
      const ruta = d.getAttribute('data-media-id') || d.querySelector('a[href*="/edit/"]')?.getAttribute('href') || img?.getAttribute('src') || d.querySelector('video')?.getAttribute('poster') || ''
      // La dirección puede llevar una firma que caduca: vale su ruta y, si lo trae, el parámetro que dice cuál es.
      let clave = ruta.split(/[?#]/)[0]
      const datos = new URLSearchParams(ruta.split('?')[1]?.split('#')[0])
      const id = ['mediaId', 'assetId', 'name', 'id'].find((n) => datos.get(n))
      if (id) clave += `?${id}=${datos.get(id)}`
      if (/^(blob|data):/.test(clave)) clave = img?.getAttribute('data-media-id') ?? ''
      const video = !!d.querySelector('flow-video-tile, video') || /play_(?:arrow|circle)/.test(texto)
      const lista = !d.querySelector('flow-pending-tile') && !/\d+\s*%/.test(texto) && (video || (!!img?.naturalWidth && !img.src.startsWith('data:')))
      return { clave, indice, video, lista }
    })
  ).catch((): Tarjeta[] => [])
  // Una identidad repetida no distingue nada.
  return todas.map((t) => (todas.some((o) => o !== t && o.clave === t.clave) ? { ...t, clave: '' } : t))
}

/** Si la tarjeta ya estaba antes del pedido. La que aún genera nunca lo es. */
export const esAnterior = (t: Tarjeta | undefined, anteriores: string[]) => !!t?.lista && !!t.clave && anteriores.includes(t.clave)

/** La identidad de lo recién hecho: la primera de la galería, si está lista y no estaba antes. */
export function recienCreada(lista: Tarjeta[], video: boolean, anteriores: string[]): string | undefined {
  const t = lista[0]
  return t?.lista && t.video === video && t.clave && !anteriores.includes(t.clave) ? t.clave : undefined
}
