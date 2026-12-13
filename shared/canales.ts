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

/**
 * Un video sin canal elegido también se entrega (la pantalla «Publicar» de «Mis videos»), en `estilos/<estilo>/…`, con
 * `publicar.md` para las cuatro redes.
 */
export const SIN_CANAL: Canal = { id: '', nombre: 'ninguno', redes: Object.keys(REDES_CANAL) as RedCanal[] }

/** La línea `Canal:` del primer mensaje de un video: de qué canal es, sus redes y dónde se entrega (`video-base/CANAL.md`). */
export function lineaCanal(c: Canal, entrega: string): string {
  const redes = c.redes.length ? c.redes.map((r) => REDES_CANAL[r]).join(', ') : 'ninguna marcada: escríbelo para YouTube y TikTok'
  return `Canal: ${c.nombre} (redes: ${redes}). Al terminar, entrega en ${entrega} el video final, su miniatura y publicar.md con el título, la descripción y los tags de cada una de esas redes (cómo, en video-base/CANAL.md).`
}

/**
 * La pantalla «Publicar» de un video (`GET /api/publicar?ruta=…`, `server/publicar.ts`): su carpeta de entrega, el MP4
 * que hay en ella, si tiene miniatura, su `publicar.md` y cuándo lo marcaste como programado a mano. Sin `entrega`, aún
 * no se preparó (los videos de antes de esto, o de una carpeta de fuera).
 */
export interface PublicarVideo {
  entrega?: string
  video?: string
  miniatura?: boolean
  md?: string
  aMano?: number
}

/** Un texto de `publicar.md` para copiar: «Título», «Descripción», «Tags»… */
export interface CampoPublicar {
  nombre: string
  texto: string
}

/**
 * `publicar.md` en partes, para copiar cada una con un clic: el título (`# …`) y, por red (`## YouTube`), sus campos
 * (`**Título:** …`; lo que sigue hasta el siguiente campo es del mismo). Lo que va suelto en una red es su «Texto».
 */
export function partesDePublicar(md: string): { titulo: string; redes: { red: string; campos: CampoPublicar[] }[] } {
  let titulo = ''
  const redes: { red: string; campos: CampoPublicar[] }[] = []
  for (const linea of md.replace(/\r/g, '').split('\n')) {
    const h1 = /^#\s+(.+)$/.exec(linea)
    const h2 = /^##\s+(.+)$/.exec(linea)
    if (h1 && !redes.length) titulo ||= h1[1].trim()
    else if (h2) redes.push({ red: h2[1].trim(), campos: [] })
    else if (redes.length) {
      const red = redes[redes.length - 1]
      const campo = /^\*\*([^*]+?):?\*\*:?\s*(.*)$/.exec(linea)
      if (campo) red.campos.push({ nombre: campo[1].trim(), texto: campo[2] })
      else if (red.campos.length || linea.trim()) {
        if (!red.campos.length) red.campos.push({ nombre: 'Texto', texto: '' })
        const ultimo = red.campos[red.campos.length - 1]
        ultimo.texto = ultimo.texto ? `${ultimo.texto}\n${linea}` : linea
      }
    }
  }
  for (const r of redes) for (const c of r.campos) c.texto = c.texto.trim()
  return { titulo, redes: redes.map((r) => ({ ...r, campos: r.campos.filter((c) => c.texto) })) }
}
