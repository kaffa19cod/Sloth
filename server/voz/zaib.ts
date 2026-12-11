import type { VozApi } from '../../shared/types.ts'
import { pcmDeMp3 } from './voices-cloning.ts'

/**
 * ZaibTTS (https://zaibtts.com), las voces de La Fábrica: ElevenLabs, MiniMax, Fish Audio, Kokoro, Vbee y voces estándar
 * en una sola cuenta, y clonar la tuya gratis con 3 a 30 s de grabación. Cada quien pone su llave (`ztts_…`, en su
 * «Developer API»), que paga sus créditos: La Fábrica no pone saldo.
 *
 * Su API (`/api/v1`, llave en `X-API-Key`, vista el 10 de diciembre de 2026): `POST /text-to-speech` `{text, voice_id,
 * speed}` da el `audio_url` de una vez con las voces estándar, o `task_id` (y `poll_url`) con las demás, que se espera en
 * `GET /task/<id>` hasta que trae su `audio_url`. El audio es MP3, que ffmpeg pasa a PCM. Voces: `GET /voices?provider=`;
 * las tuyas, `GET /clones`; clonar, `POST /clones` con `audio_file` (da `clone_…`); saldo, `GET /balance`.
 *
 * Las respuestas se leen sin dar nada por hecho (lista suelta o dentro de `voices`/`data`, `voice_id` o `id`), porque su
 * documentación no enseña su forma completa.
 */

export const ZAIB = 'https://zaibtts.com/api/v1'
/** Lo más que se espera una tarea de sus voces de estudio. */
const ESPERA_TAREA = 10 * 60_000
const FRECUENCIA = 44_100
/** Sus proveedores de voz (`GET /voices?provider=`), del más natural al más barato. */
const PROVEEDORES = ['elevenlabs', 'minimax', 'fishaudio', 'kokoro', 'vbee', 'edge', 'local_edge']

type Pedir = (ruta: string, datos?: { json?: unknown; form?: FormData }) => Promise<Response>
type Obj = Record<string, unknown>

const texto = (...v: unknown[]) => v.find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim() ?? ''
/** La lista de una respuesta: suelta, o en `voices`, `clones`, `data` o `items` (y esos, a su vez, con `voices`). */
export function lista(r: unknown): Obj[] {
  if (Array.isArray(r)) return r.filter((x): x is Obj => !!x && typeof x === 'object')
  if (!r || typeof r !== 'object') return []
  const o = r as Obj
  for (const k of ['voices', 'clones', 'history', 'data', 'items', 'results']) if (o[k]) return lista(o[k])
  return []
}

/** Una voz de su lista, como la ve el menú «Voz». */
export function vozZaib(v: Obj, propia: boolean): VozApi | undefined {
  const id = texto(v.voice_id, v.id, v.voiceId)
  if (!id) return
  const idioma = texto(v.language, v.locale, v.lang, v.language_tag)
  const como = [texto(v.gender), texto(v.accent), idioma, texto(v.provider)].filter(Boolean).join(', ')
  const muestra = texto(v.preview_url, v.sample_url, v.preview, v.audio_url)
  const de = texto(v.provider)
  return {
    id,
    nombre: texto(v.name, v.voice_name, v.display_name) || id,
    descripcion: (como || texto(v.description)).slice(0, 80),
    propia,
    ...(/^https:\/\//.test(muestra) ? { muestra } : {}),
    ...(de ? { de } : {})
  }
}

const enEspanol = (v: VozApi) => /\b(es|spa|spanish|español)\b|es-[a-z]{2}/i.test(v.descripcion)

export async function vocesZaib(pedir: Pedir): Promise<VozApi[]> {
  const json = (r: Response) => r.json() as Promise<unknown>
  // La primera prueba la llave: si no sirve, falla aquí. Las demás, si un proveedor no responde, se saltan.
  const tuyas = await pedir('/clones').then(json)
  const [historial, ...listas] = await Promise.all([
    pedir('/history?limit=100&source=all').then(json, () => []),
    // Con `limit` por si deja pedir más; si no lo acepta, sin él.
    ...PROVEEDORES.map((p) => pedir(`/voices?provider=${p}&limit=1000`).catch(() => pedir(`/voices?provider=${p}`)).then(json, () => []))
  ])
  const propias = lista(tuyas).map((v) => vozZaib(v, true)).filter((v): v is VozApi => !!v)
  const ya = new Set(propias.map((v) => v.id))
  // Su catálogo por API trae unas 30 por proveedor: las que usas en ZaibTTS salen de tu historial.
  const usadas = usadasDe(historial).filter((v) => !ya.has(v.id) && (ya.add(v.id), true))
  const demas = listas.flatMap((l, i) => lista(l).map((v) => vozZaib({ provider: PROVEEDORES[i], ...v }, false))).filter((v): v is VozApi => !!v && !ya.has(v.id) && (ya.add(v.id), true))
  // Primero las tuyas y las de español; el menú busca entre todas.
  return [...propias, ...usadas, ...demas.filter(enEspanol), ...demas.filter((v) => !enEspanol(v))].slice(0, 700)
}

/** Las voces de tus generaciones recientes (`GET /history`), con el nombre que traigan. */
export function usadasDe(historial: unknown): VozApi[] {
  const voces: VozApi[] = []
  for (const h of lista(historial)) {
    const id = texto(h.voice_id, (h.voice as Obj | undefined)?.voice_id, typeof h.voice === 'string' ? h.voice : undefined)
    if (!id || voces.some((v) => v.id === id)) continue
    const nombre = texto(h.voice_name, (h.voice as Obj | undefined)?.name, h.voice_label) || id
    voces.push({ id, nombre, descripcion: /^([a-z]+)_/.exec(id)?.[1] ?? '', propia: false, de: 'usadas' })
  }
  return voces
}

/** El audio de un trozo: el MP3 de una vez o el de su tarea, como PCM de 16 bits mono. */
export async function hablarZaib(pedir: Pedir, id: string, trozo: string, espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))) {
  const r = await pedir('/text-to-speech', { json: { text: trozo, voice_id: id, speed: 1.0, with_transcript: false } })
  const bajar = async (url: string) => {
    const a = await fetch(url, { signal: AbortSignal.timeout(5 * 60_000) })
    if (!a.ok) throw new Error(`ZaibTTS no dejó bajar el audio (HTTP ${a.status}).`)
    return new Uint8Array(await a.arrayBuffer())
  }
  let mp3: Uint8Array
  if (/^audio\//.test(r.headers.get('content-type') ?? '')) mp3 = new Uint8Array(await r.arrayBuffer())
  else {
    let d = (await r.json()) as Obj
    const tarea = texto(d.task_id, (d.data as Obj | undefined)?.task_id)
    const hasta = Date.now() + ESPERA_TAREA
    while (!urlDe(d)) {
      if (!tarea) throw new Error(`ZaibTTS no devolvió audio: ${JSON.stringify(d).slice(0, 200)}`)
      if (/fail|error|cancel/i.test(texto(d.status, (d.data as Obj | undefined)?.status))) throw new Error(`ZaibTTS no pudo generar la voz: ${texto(d.error, d.message, d.detail) || 'su tarea falló'}.`)
      if (Date.now() > hasta) throw new Error('ZaibTTS tardó más de 10 minutos en generar la voz.')
      await espera(2500)
      d = (await (await pedir(`/task/${encodeURIComponent(tarea)}`)).json()) as Obj
    }
    mp3 = await bajar(urlDe(d)!)
  }
  return { pcm: await pcmDeMp3(mp3), frecuencia: FRECUENCIA, canales: 1 }
}

const urlDe = (d: Obj) => {
  const u = texto(d.audio_url, (d.data as Obj | undefined)?.audio_url, (d.result as Obj | undefined)?.audio_url)
  return /^https?:\/\//.test(u) ? u : undefined
}

export async function clonarZaib(pedir: Pedir, nombre: string, audio: Blob, archivo: string): Promise<string> {
  const f = new FormData()
  for (const [k, v] of Object.entries({ voice_name: nombre, language_tag: 'Spanish', noise_reduction: 'true' })) f.append(k, v)
  f.append('audio_file', audio, archivo)
  const d = (await (await pedir('/clones', { form: f })).json()) as Obj
  const id = texto(d.voice_id, d.id, (d.data as Obj | undefined)?.voice_id, (d.clone as Obj | undefined)?.voice_id)
  if (!id) throw new Error('ZaibTTS clonó la voz pero no dijo su id: vuelve a leer tus voces en Opciones → Voz.')
  return id
}

/** Tus créditos (`GET /balance`), para Opciones. */
export async function planZaib(pedir: Pedir) {
  const d = (await (await pedir('/balance')).json()) as Obj
  const n = [d.balance, d.credits, (d.data as Obj | undefined)?.balance, (d.data as Obj | undefined)?.credits].find((x) => typeof x === 'number' || (typeof x === 'string' && x.trim() !== '' && !isNaN(Number(x))))
  return { gratis: false, nombre: n === undefined ? '' : `${Number(n).toLocaleString('es-MX')} créditos`, clonar: true }
}
