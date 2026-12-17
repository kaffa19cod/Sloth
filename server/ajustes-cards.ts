import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Card } from '../shared/types.ts'
import { guardar } from './disco.ts'
import { bytes, cuerpo, json as send } from './http.ts'
import { servir } from './etapas.ts'

/**
 * Lo que cada quien cambia de una card desde el carrusel del inicio: su nombre, su foto y si está archivada. Va aparte, en
 * `data/ajustes-cards.json` y `data/fotos-cards`, para que valga igual con los estilos de La Fábrica (cuyo cards.json
 * reemplaza cada versión) que con los tuyos. El nombre pisa `title`; la foto sale en `Card.foto` y la card la enseña en
 * vez del cuadro de su último video. Archivar (un estilo viejo, o uno que ya tiene su v2) lo quita del carrusel, del
 * catálogo y del menú de «/» (`Card.archivado`); sus hilos y sus videos siguen igual, y se desarchiva en Opciones.
 */

interface Ajuste {
  titulo?: string
  /** El archivo en `data/fotos-cards`: su nombre cambia con la foto, así la URL no se queda en la caché. */
  foto?: string
  archivado?: boolean
}

const TIPOS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }
/** De sobra para una foto; más es un video o un error. */
const MAXIMO = 15 * 1024 * 1024

export function ajustesCards(datos: string, cards: () => Card[], alCambiar: () => void) {
  const archivo = join(datos, 'ajustes-cards.json')
  const fotos = join(datos, 'fotos-cards')
  let ajustes: Record<string, Ajuste> = {}
  try {
    const leido = JSON.parse(readFileSync(archivo, 'utf8'))
    if (leido && typeof leido === 'object') ajustes = leido
  } catch {}

  function escribir() {
    for (const [id, a] of Object.entries(ajustes)) if (!a.titulo && !a.foto && !a.archivado) delete ajustes[id]
    mkdirSync(datos, { recursive: true })
    guardar(archivo, JSON.stringify(ajustes, null, 2) + '\n')
    alCambiar()
  }

  function quitarFoto(id: string) {
    const f = ajustes[id]?.foto
    if (f) rmSync(join(fotos, f), { force: true })
  }

  /** Las cards con su nombre, su foto y su archivado de cada quien. */
  function aplicar(lista: Card[]): Card[] {
    return lista.map((c) => {
      const a = ajustes[c.id]
      if (!a) return c
      return { ...c, ...(a.titulo ? { title: a.titulo } : {}), ...(a.foto && existsSync(join(fotos, a.foto)) ? { foto: `/api/fotos-cards/${a.foto}` } : {}), ...(a.archivado ? { archivado: true } : {}) }
    })
  }

  /**
   * `POST /api/cards/<id>/nombre` `{ titulo }`: vacío, vuelve al de siempre. `POST /api/cards/<id>/foto` con la imagen
   * de cuerpo; `DELETE`, la quita. `POST /api/cards/<id>/archivar` `{ archivado }` la archiva o la desarchiva. `GET /api/fotos-cards/<archivo>` sirve una.
   */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const servida = /^\/api\/fotos-cards\/([\w-]+\.(?:jpg|png|webp|gif))$/.exec(url.pathname)
    if (servida && req.method === 'GET') return servir(req, res, join(fotos, servida[1]))
    const m = /^\/api\/cards\/([\w-]+)\/(nombre|foto|archivar)$/.exec(url.pathname)
    if (!m) return false
    const [, id, que] = m
    if (!cards().some((c) => c.id === id)) return send(res, 404, { error: 'No existe esa card' })
    const a = (ajustes[id] ??= {})

    if (que === 'nombre' && req.method === 'POST') {
      const { titulo } = await cuerpo<{ titulo?: unknown }>(req)
      const limpio = typeof titulo === 'string' ? titulo.replace(/\s+/g, ' ').trim().slice(0, 60) : ''
      if (limpio) a.titulo = limpio
      else delete a.titulo
      escribir()
      return send(res, 200, { ok: true })
    }

    if (que === 'archivar' && req.method === 'POST') {
      const { archivado } = await cuerpo<{ archivado?: unknown }>(req)
      if (archivado === true) a.archivado = true
      else delete a.archivado
      escribir()
      return send(res, 200, { ok: true })
    }

    if (que === 'foto' && req.method === 'POST') {
      const ext = TIPOS[String(req.headers['content-type'] ?? '').split(';')[0].trim()]
      if (!ext) return send(res, 415, { error: 'Elige una imagen JPG, PNG, WebP o GIF.' })
      const datosFoto = await bytes(req)
      if (!datosFoto.length || datosFoto.length > MAXIMO) return send(res, 413, { error: 'La imagen no puede pasar de 15 MB.' })
      mkdirSync(fotos, { recursive: true })
      const nombre = `${id}-${createHash('sha1').update(datosFoto).digest('hex').slice(0, 10)}.${ext}`
      if (nombre !== a.foto) quitarFoto(id)
      guardar(join(fotos, nombre), datosFoto)
      a.foto = nombre
      escribir()
      return send(res, 200, { foto: `/api/fotos-cards/${nombre}` })
    }

    if (que === 'foto' && req.method === 'DELETE') {
      quitarFoto(id)
      delete a.foto
      escribir()
      return send(res, 200, { ok: true })
    }
    return false
  }

  return { aplicar, api }
}
