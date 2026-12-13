import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, extname, join, sep } from 'node:path'
import { REDES_CANAL, SIN_CANAL, type PublicarVideo } from '../shared/canales.ts'
import type { Card, VideoHecho } from '../shared/types.ts'
import { copiarA, miniaturaDe, type canales } from './canales.ts'
import { guardar, huella } from './disco.ts'
import { folderOf, servir, videosDe } from './etapas.ts'
import { cuerpo, json } from './http.ts'
import { redactar } from './redactar.ts'
import { textosDelVideo } from './redes/index.ts'
import type { Sessions } from './sessions.ts'

/**
 * La pantalla «Publicar» de «Mis videos» (`web/src/Publicar.tsx`), para quien sube sus videos a mano: la carpeta de entrega
 * del video (el MP4, su miniatura y `publicar.md`, `skills/video-base/CANAL.md`), que se abre en el Explorador, y la
 * marca «Ya lo programé a mano», con la que «Mis videos» filtra los que faltan.
 *
 * Los videos nuevos ya traen su entrega (`deCanal` en `server/rutas-sesiones.ts`). A los de antes, o de una carpeta de
 * fuera, «Preparar» les hace una: copia el video y la miniatura y escribe `publicar.md` con su guion (`redactar`).
 *
 * En `data/publicar.json`: las marcas, por huella del video (`huella` de `server/disco.ts`: valen aunque se mueva o se
 * renombre), y las entregas de los videos sin hilo, por ruta. Las de un hilo van en su meta (`entrega`).
 */
interface Datos {
  aMano: Record<string, number>
  entregas: Record<string, string>
}

/** Lo que pide `redactar` de vuelta: el `publicar.md` entero. */
const ESQUEMA = { type: 'object', additionalProperties: false, required: ['md'], properties: { md: { type: 'string' } } }

export function pantallaPublicar(app: string, sessions: Sessions, cards: () => Card[], misCanales: ReturnType<typeof canales>) {
  const archivo = join(app, 'data', 'publicar.json')
  let datos: Datos | null = null

  function leer(): Datos {
    if (datos) return datos
    try {
      const d = JSON.parse(readFileSync(archivo, 'utf8')) as Partial<Datos>
      datos = { aMano: d.aMano ?? {}, entregas: d.entregas ?? {} }
    } catch {
      datos = { aMano: {}, entregas: {} }
    }
    return datos
  }
  function escribir() {
    mkdirSync(dirname(archivo), { recursive: true })
    guardar(archivo, JSON.stringify(leer(), null, 2))
  }

  /** Cuándo se marcó como programado a mano, si se marcó. */
  function aMano(ruta: string): number | undefined {
    const marcas = leer().aMano
    if (!Object.keys(marcas).length) return undefined
    const h = huella(ruta)
    return h ? marcas[h] : undefined
  }

  const buscar = (ruta: string): VideoHecho | undefined =>
    cards()
      .flatMap((c) => (c.etapas?.length ? videosDe(c, sessions) : []))
      .find((v) => v.ruta === ruta)

  const metaDe = (v: VideoHecho) => (v.sessionId ? sessions.meta(v.sessionId) : undefined)

  function entregaDe(v: VideoHecho): string | undefined {
    const e = metaDe(v)?.entrega ?? leer().entregas[v.ruta]
    return e && existsSync(e) ? e : undefined
  }

  /** El MP4 de la entrega: el único que hay, o el que se llama como el original. */
  function videoEn(entrega: string, ruta: string): string | undefined {
    const mp4 = readdirSync(entrega).filter((f) => extname(f).toLowerCase() === '.mp4')
    const f = mp4.length === 1 ? mp4[0] : mp4.find((x) => x === basename(ruta))
    return f && join(entrega, f)
  }

  function estado(v: VideoHecho): PublicarVideo {
    const marca = aMano(v.ruta)
    const entrega = entregaDe(v)
    if (!entrega) return { ...(marca ? { aMano: marca } : {}) }
    let md: string | undefined
    try {
      md = readFileSync(join(entrega, 'publicar.md'), 'utf8')
    } catch {}
    return { entrega, video: videoEn(entrega, v.ruta), miniatura: !!miniaturaDe(entrega), ...(md !== undefined ? { md } : {}), ...(marca ? { aMano: marca } : {}) }
  }

  /** La carpeta de trabajo de un video: la de su hilo o, si es de fuera, la de antes de `out/`. */
  function carpetaDe(v: VideoHecho): string {
    const meta = metaDe(v)
    if (meta) return folderOf(meta)
    const partes = v.ruta.split(`${sep}out${sep}`)
    return partes.length > 1 ? partes[0] : dirname(v.ruta)
  }

  /**
   * Le hace su entrega a un video que no la tiene, o completa la que tiene: el video, la miniatura y, si falta,
   * `publicar.md`, escrito por el agente con que se hizo con lo que hay en su carpeta.
   */
  async function preparar(v: VideoHecho): Promise<PublicarVideo> {
    const meta = metaDe(v)
    const card = cards().find((c) => c.id === v.cardId)
    const canal = misCanales.canal(meta?.canal)
    let entrega = entregaDe(v)
    if (!entrega) {
      entrega = misCanales.entregaDe(canal, meta?.title ?? v.titulo, card?.title)
      if (meta) sessions.setEntrega(meta.id, entrega, entrega)
      else (leer().entregas[v.ruta] = entrega), escribir()
    }
    const carpeta = carpetaDe(v)
    await copiarA(entrega, [v.ruta], carpeta)
    const md = join(entrega, 'publicar.md')
    if (!existsSync(md)) {
      const redes = (canal?.redes.length ? canal.redes : canal ? (['youtube', 'tiktok'] as const) : SIN_CANAL.redes).map((r) => REDES_CANAL[r])
      const texto = await escribirPublicar(meta?.model, carpeta, v, card?.title ?? v.cardId, redes)
      guardar(md, texto.endsWith('\n') ? texto : `${texto}\n`)
    }
    // Con el título ya escrito, el MP4 y la carpeta se llaman como el video (`entregar`).
    if (meta && card) await misCanales.entregar(sessions.meta(meta.id), card, (nueva, pedida) => sessions.setEntrega(meta.id, nueva, pedida))
    return estado(buscar(v.ruta) ?? v)
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname
    if (!path.startsWith('/api/publicar')) return false
    const post = req.method === 'POST'
    const pedido = post ? await cuerpo<{ ruta?: string; si?: boolean; md?: string }>(req) : { ruta: url.searchParams.get('ruta') ?? '' }
    const v = buscar(String(pedido.ruta ?? ''))
    if (!v) return json(res, 404, { error: 'Ese video ya no está.' })
    if (path === '/api/publicar' && req.method === 'GET') return json(res, 200, estado(v))
    if (path === '/api/publicar/miniatura' && req.method === 'GET') {
      const e = entregaDe(v)
      const m = e && miniaturaDe(e)
      return m ? servir(req, res, m, 'no-cache') : json(res, 404, { error: 'Sin miniatura' })
    }
    if (path === '/api/publicar/preparar' && post) {
      try {
        return json(res, 200, await preparar(v))
      } catch (e) {
        return json(res, 500, { error: `No se pudo preparar: ${e instanceof Error ? e.message.split('\n')[0] : e}` })
      }
    }
    // Lo que cambiaste a mano en la pantalla.
    if (path === '/api/publicar/md' && post) {
      const e = entregaDe(v)
      if (!e) return json(res, 409, { error: 'Prepáralo primero.' })
      guardar(join(e, 'publicar.md'), String(pedido.md ?? ''))
      return json(res, 200, estado(v))
    }
    if (path === '/api/publicar/a-mano' && post) {
      const h = huella(v.ruta)
      if (!h) return json(res, 404, { error: 'Ese video ya no está.' })
      if (pedido.si) leer().aMano[h] = Date.now()
      else delete leer().aMano[h]
      escribir()
      return json(res, 200, estado(v))
    }
    return false
  }

  return { api, aMano }
}

/** El `publicar.md` de un video ya hecho, con el formato de `video-base/CANAL.md`. */
async function escribirPublicar(model: string | undefined, carpeta: string, v: VideoHecho, estilo: string, redes: string[]): Promise<string> {
  const contexto = textosDelVideo(carpeta)
  const prompt = [
    `Escribe el archivo publicar.md de un video ya terminado, para que su autor lo suba a mano a sus redes: ${redes.join(', ')}.`,
    `El video es «${v.titulo}» (\`${basename(v.ruta)}\`), del estilo «${estilo}». Abajo van los archivos de su carpeta: el guion y sus notas.`,
    ``,
    `Con este formato, una sección por red y nada de las que no están:`,
    ``,
    `# <Título del video: el de verdad, no el pedido>`,
    ``,
    `## YouTube`,
    `**Título:** <hasta 100 caracteres; el gancho, no el resumen>`,
    `**Descripción:**`,
    `<3 a 6 líneas: de qué va, lo que se aprende y una llamada a suscribirse>`,
    `**Tags:** tag uno, tag dos, … (10 a 15, separados por comas, sin #)`,
    ``,
    `## TikTok`,
    `**Descripción:** <1 o 2 líneas con el gancho> #hashtag #hashtag … (3 a 6)`,
    ``,
    `## Instagram`,
    `**Descripción:** <2 a 4 líneas> #hashtag … (5 a 10)`,
    ``,
    `## Facebook Reels`,
    `**Descripción:** <1 a 3 líneas> #hashtag … (3 a 5)`,
    ``,
    `En el idioma del video, con sus acentos, y cada texto pensado para su red (YouTube busca palabras; TikTok e Instagram, el gancho). Sin emojis de relleno. No inventes nada que no esté en los archivos.`,
    contexto || `\n(En su carpeta no quedó el guion: escribe con el título y el nombre del archivo.)`
  ].join('\n')
  let error: unknown
  for (const m of new Set([model, undefined])) {
    try {
      const salida = await redactar(m, carpeta, prompt, 'Escribes el texto de videos para redes. No uses herramientas ni abras archivos: contesta solo con el JSON que se pide.', ESQUEMA)
      const md = (JSON.parse(/\{[\s\S]*\}/.exec(salida)?.[0] ?? 'null') as { md?: string } | null)?.md?.trim()
      if (md?.startsWith('#')) return md
      error = new Error('El agente no devolvió el texto.')
    } catch (e) {
      error = e
    }
  }
  throw error
}
