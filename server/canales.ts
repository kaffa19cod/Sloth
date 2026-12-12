import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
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

  /**
   * Copia a la entrega lo terminado del hilo que aún no está ahí, o que cambió: el video y su portada como miniatura.
   * En cuanto `publicar.md` trae el título (`# …`), el MP4 y la carpeta se llaman como el video, no como el pedido: el
   * nombre del archivo es lo primero que ven YouTube y las demás redes. `alMover` guarda la carpeta nueva en el hilo.
   */
  async function entregar(meta: SessionMeta | undefined, card: Card | undefined, alMover?: (entrega: string, pedida: string) => void): Promise<void> {
    if (!meta?.entrega || !card) return
    const carpeta = folderOf(meta)
    const videos = terminados(card, carpeta)
    if (!videos.length) return
    mkdirSync(meta.entrega, { recursive: true })
    const pedida = meta.entregaPedida ?? meta.entrega
    // El agente solo conoce la carpeta de su primer mensaje: lo que dejó ahí tras el cambio de nombre (otra versión de
    // `publicar.md`) se pasa a la de ahora.
    if (pedida !== meta.entrega && existsSync(pedida)) {
      for (const f of readdirSync(pedida)) renameSync(join(pedida, f), join(meta.entrega, f))
      rmSync(pedida, { recursive: true, force: true })
    }
    const titulo = tituloDe(meta.entrega)
    const copiar = async (de: string, a: string) => {
      const destino = join(meta.entrega!, a)
      const o = statSync(de)
      const d = existsSync(destino) ? statSync(destino) : undefined
      if (d && d.size === o.size && d.mtimeMs >= o.mtimeMs) return
      await copyFile(de, destino)
    }
    for (const v of videos) {
      const nombre = titulo && videos.length === 1 ? `${titulo}${extname(v.ruta)}` : basename(v.ruta)
      await copiar(join(carpeta, v.ruta), nombre)
      // Las copias de antes (con el nombre del archivo de trabajo o con otro título) sobran.
      if (videos.length === 1)
        for (const f of readdirSync(meta.entrega)) if (f !== nombre && extname(f).toLowerCase() === extname(nombre).toLowerCase()) rmSync(join(meta.entrega, f), { force: true })
    }
    for (const p of portadas(carpeta)) await copiar(p, videos.length === 1 || basename(p).startsWith('portada.') ? `miniatura${extname(p)}` : `miniatura-${basename(p)}`)
    // Con algo aún en segundo plano no se mueve: podría estar escribiendo ahí.
    if (!titulo || meta.background?.length) return
    const [, dia, extra = ''] = /-(\d{4}-\d{2}-\d{2})(-\d+)?$/.exec(basename(meta.entrega)) ?? []
    const fecha = dia ? new Date(`${dia}T12:00:00`) : new Date()
    const base = join(dirname(meta.entrega), carpetaDeEntrega(titulo, fecha))
    if (meta.entrega === base + extra) return
    let nueva = base
    for (let n = 2; existsSync(nueva); n++) nueva = `${base}-${n}`
    try {
      renameSync(meta.entrega, nueva)
    } catch {
      return // Abierta en el Explorador, o en uso: se intenta al acabar el siguiente turno.
    }
    alMover?.(nueva, pedida)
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

/** El título del video, como nombre de archivo válido, de la primera línea `# …` de `publicar.md` en su entrega (`video-base/CANAL.md`). */
export function tituloDe(entrega: string): string | undefined {
  try {
    const t = /^#[ \t]+(.+)$/m.exec(readFileSync(join(entrega, 'publicar.md'), 'utf8'))?.[1].trim()
    // Sin `¿…?`: Windows no deja el cierre en un nombre, y el «¿» solo se ve raro.
    const nombre = t && nombreDeCarpeta(t.replace(/[¿?]+/g, ' '))
    return nombre && nombre !== 'canal' ? nombre : undefined
  } catch {
    return undefined
  }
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
