import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { carpetaDeEntrega, limpiarCanales, nombreDeCarpeta, type Canal, type CanalesApi, type CanalesConf } from '../shared/canales.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { guardar } from './disco.ts'
import { folderOf, terminados } from './etapas.ts'
import { cuerpo, json } from './http.ts'

/**
 * Tus canales (`shared/canales.ts`), en `data/canales.json`, que ninguna actualización toca. Al crear un video de un canal,
 * su carpeta de entrega (`<carpeta>/canales/<canal>/<video>-<fecha>`) se fija en su hilo (`entrega`); al acabar cada
 * turno, La Fábrica copia ahí lo terminado (el video y la portada como miniatura), y el agente escribe `publicar.md`
 * (`skills/video-base/CANAL.md`).
 */
export const CARPETA_POR_DEFECTO = join(homedir(), 'Videos', 'La Fabrica')

export function canales(app: string) {
  const archivo = join(app, 'data', 'canales.json')

  function leer(): CanalesConf {
    try {
      return limpiarCanales(JSON.parse(readFileSync(archivo, 'utf8')))
    } catch {
      return { canales: [], carpeta: '' }
    }
  }

  const raiz = () => leer().carpeta || CARPETA_POR_DEFECTO
  const canal = (id?: string): Canal | undefined => (id ? leer().canales.find((c) => c.id === id) : undefined)

  /** La carpeta donde se entrega un video nuevo de ese canal, sin chocar con otra que ya exista. */
  function entregaDe(c: Canal, video: string): string {
    const base = join(raiz(), 'canales', nombreDeCarpeta(c.nombre || c.id), carpetaDeEntrega(video))
    let ruta = base
    for (let n = 2; existsSync(ruta); n++) ruta = `${base}-${n}`
    return ruta
  }

  /** Copia a la entrega lo terminado del hilo que aún no está ahí, o que cambió: el video y su portada como miniatura. */
  async function entregar(meta: SessionMeta | undefined, card: Card | undefined): Promise<void> {
    if (!meta?.entrega || !card) return
    const carpeta = folderOf(meta)
    const videos = terminados(card, carpeta)
    if (!videos.length) return
    mkdirSync(meta.entrega, { recursive: true })
    const copiar = async (de: string, a: string) => {
      const destino = join(meta.entrega!, a)
      const o = statSync(de)
      const d = existsSync(destino) ? statSync(destino) : undefined
      if (d && d.size === o.size && d.mtimeMs >= o.mtimeMs) return
      await copyFile(de, destino)
    }
    for (const v of videos) await copiar(join(carpeta, v.ruta), basename(v.ruta))
    for (const p of portadas(carpeta)) await copiar(p, videos.length === 1 || basename(p).startsWith('portada.') ? `miniatura${extname(p)}` : `miniatura-${basename(p)}`)
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    // «Abrir»: la carpeta `canales` de la entrega, creada si aún no existe, para señalarla en el Explorador.
    if (path === '/api/canales/carpeta' && req.method === 'POST') {
      const ruta = join(raiz(), 'canales')
      mkdirSync(ruta, { recursive: true })
      return json(res, 200, { ruta })
    }
    if (path !== '/api/canales') return false
    if (req.method === 'GET') return json(res, 200, { ...leer(), porDefecto: CARPETA_POR_DEFECTO } satisfies CanalesApi)
    if (req.method === 'POST') {
      const conf = limpiarCanales(await cuerpo(req))
      mkdirSync(join(app, 'data'), { recursive: true })
      guardar(archivo, JSON.stringify(conf, null, 2))
      return json(res, 200, { ...conf, porDefecto: CARPETA_POR_DEFECTO } satisfies CanalesApi)
    }
    return false
  }

  return { leer, canal, entregaDe, entregar, api }
}

/** La portada de un video (`video-base/PORTADA.md`): `portada.png` o `.jpg` en su raíz, o las de `portada/` si son varias. */
function portadas(carpeta: string): string[] {
  const sueltas = ['portada.png', 'portada.jpg', 'miniatura.png', 'miniatura.jpg'].map((f) => join(carpeta, f)).filter((f) => existsSync(f))
  if (sueltas.length) return sueltas.slice(0, 1)
  try {
    return readdirSync(join(carpeta, 'portada')).filter((f) => /\.(png|jpe?g)$/i.test(f)).map((f) => join(carpeta, 'portada', f))
  } catch {
    return []
  }
}
