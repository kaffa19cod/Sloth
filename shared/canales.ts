/**
 * Tus canales (Opciones → Canales): cada uno con su nombre, las redes donde publica y, si quieres, su voz de ZaibTTS
 * ya elegida. Al empezar un video se elige de qué canal es (el menú «Canal» del compositor): su voz va sola, su hilo lo
 * recuerda (`SessionMeta.canal`), «Mis videos» los filtra por canal y lo terminado se entrega en tu carpeta
 * `canales/<canal>/<video>-<fecha>`, con su miniatura y un `publicar.md` con el título, la descripción y los tags de
 * cada red (`server/canales.ts`, `skills/video-base/CANAL.md`).
 */

export type RedCanal = 'youtube' | 'tiktok' | 'facebook' | 'instagram'
export const REDES_CANAL: Record<RedCanal, string> = { youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook Reels', instagram: 'Instagram' }

/** Los modelos de ZaibTTS que se pueden dejar puestos en un canal, con el nombre que se ve. */
export type ModeloZaib = 'minimax' | 'fishaudio' | 'elevenlabs'
export const MODELOS_ZAIB: Record<ModeloZaib, string> = { minimax: 'MiniMax', fishaudio: 'Fish Audio', elevenlabs: 'ElevenLabs' }

export interface Canal {
  id: string
  nombre: string
  redes: RedCanal[]
  /** Su voz de ZaibTTS: el modelo y el id de la voz (el `voice_id` de ZaibTTS). */
  voz?: { modelo: ModeloZaib; id: string }
}

export interface CanalesConf {
  canales: Canal[]
  /** Donde se entregan los videos terminados: dentro va `canales/<canal>/…`. Vacía, la de siempre (`porDefecto`). */
  carpeta: string
}

/** `GET /api/canales`: lo guardado y la carpeta que se usa si no eliges otra. */
export interface CanalesApi extends CanalesConf {
  porDefecto: string
}

/** Un nombre que Windows, Mac y Linux aceptan como carpeta: sin `\ / : * ? " < > |`, ni puntos o espacios al final. */
export function nombreDeCarpeta(nombre: string): string {
  // eslint-disable-next-line no-control-regex
  const limpio = nombre.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '')
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(limpio) ? `${limpio}_` : limpio.slice(0, 80) || 'canal'
}

/** La voz de un canal como la entiende el menú «Voz» y la línea `Voz:` (`zaib:<id>`). */
export const vozDeCanal = (c: Canal | undefined): string => (c?.voz?.id.trim() ? `zaib:${c.voz.id.trim()}` : '')

/** Lo que se ve de esa voz: «MiniMax · <id>». */
export const nombreVozCanal = (c: Canal): string => (c.voz ? `${MODELOS_ZAIB[c.voz.modelo] ?? c.voz.modelo} · ${c.voz.id.trim()}` : '')

/** Lo que se queda de lo que llega: canales con nombre, sin repetir id y solo las redes que existen. */
export function limpiarCanales(datos: unknown): CanalesConf {
  const d = (datos && typeof datos === 'object' ? datos : {}) as Partial<CanalesConf>
  const ids = new Set<string>()
  const canales: Canal[] = []
  for (const c of Array.isArray(d.canales) ? d.canales : []) {
    if (!c || typeof c !== 'object') continue
    const nombre = String(c.nombre ?? '').trim().slice(0, 80)
    let id = String(c.id ?? '').replace(/[^\w-]/g, '').slice(0, 40) || Math.random().toString(36).slice(2, 10)
    while (ids.has(id)) id += '-2'
    ids.add(id)
    const redes = (Array.isArray(c.redes) ? c.redes : []).filter((r): r is RedCanal => r in REDES_CANAL)
    const modelo = c.voz?.modelo && c.voz.modelo in MODELOS_ZAIB ? c.voz.modelo : 'minimax'
    const vozId = String(c.voz?.id ?? '').trim().slice(0, 200)
    canales.push({ id, nombre, redes: [...new Set(redes)], ...(vozId ? { voz: { modelo, id: vozId } } : {}) })
  }
  return { canales, carpeta: typeof d.carpeta === 'string' ? d.carpeta.trim().slice(0, 500) : '' }
}

/** El nombre de la carpeta de un video entregado: `<video>-<AAAA-MM-DD>`. */
export function carpetaDeEntrega(video: string, fecha = new Date()): string {
  const dia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
  return `${nombreDeCarpeta(video)}-${dia}`
}

/** La línea `Canal:` del primer mensaje de un video: de qué canal es, sus redes y dónde se entrega (`video-base/CANAL.md`). */
export function lineaCanal(c: Canal, entrega: string): string {
  const redes = c.redes.length ? c.redes.map((r) => REDES_CANAL[r]).join(', ') : 'ninguna marcada: escríbelo para YouTube y TikTok'
  return `Canal: ${c.nombre} (redes: ${redes}). Al terminar, entrega en ${entrega} el video final, su miniatura y publicar.md con el título, la descripción y los tags de cada una de esas redes (cómo, en video-base/CANAL.md).`
}
