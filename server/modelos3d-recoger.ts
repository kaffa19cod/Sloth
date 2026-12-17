import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SessionMeta } from '../shared/types.ts'
import { guardar } from './disco.ts'
import { ejecutar } from './modelos3d-acciones.ts'

/**
 * La biblioteca de «Modelos 3D» se llena sola: cuando un video queda terminado y ningún otro trabaja, `modelos.py recoger`
 * guarda los objetos que modeló en su código, sin agente y sin tocar el video. Antes dependía de que el estilo le dijera
 * al agente que los guardara, y los hechos con «Nuevo estilo» no lo dicen. Va de uno en uno y con prioridad baja; los
 * videos de antes entran igual, del más nuevo al más viejo. `registro` recuerda por cuál cambio de cada hilo ya pasó, para
 * volver solo si se le pide otra cosa. Quitarlo es borrar este archivo y sus líneas en `server/index.ts`.
 */

/** Un video con muchos modelos tarda: sacar las vistas de cada uno son unos 20 s. */
const LIMITE = 60 * 60_000
/** Lo que se espera tras acabar un turno, para no adelantarse a otro video que empieza o a la copia de su entrega. */
const REPOSO = 30_000

export interface Recolector {
  sesiones(): SessionMeta[]
  /** La carpeta del video si ya está terminado; nada si no es un video o le falta. */
  terminado(meta: SessionMeta): string | undefined
  /** Si hay algún video trabajando: se espera a que acabe, para no quitarle la tarjeta a su render. */
  ocupada(): boolean
  python(): string
  /** La carpeta de la skill `modelos-3d`. */
  biblioteca: string
  registro: string
  reposo?: number
  /** Para probar sin correr Python. */
  ejecutar?: typeof ejecutar
}

export function recolectorModelos3d(d: Recolector) {
  const run = d.ejecutar ?? ejecutar
  let corriendo = false
  let reloj: NodeJS.Timeout | undefined

  function hechos(): Record<string, number> {
    try {
      return JSON.parse(readFileSync(d.registro, 'utf8'))
    } catch {
      return {}
    }
  }

  function siguiente(): { meta: SessionMeta; carpeta: string } | undefined {
    const ya = hechos()
    const quietos = d.sesiones().filter((m) => !m.running && !m.background?.length && m.acaboBien && ya[m.id] !== m.updatedAt)
    for (const meta of quietos.sort((a, b) => b.updatedAt - a.updatedAt)) {
      const carpeta = d.terminado(meta)
      // Sin código propio (los de Google Flow) no hay nada que recoger.
      if (carpeta && existsSync(join(carpeta, 'package.json')) && existsSync(join(carpeta, 'src'))) return { meta, carpeta }
    }
  }

  /** Recoge los videos que faltan, uno tras otro, hasta que no quede ninguno o alguno se ponga a trabajar. */
  async function ronda(): Promise<void> {
    if (corriendo) return
    corriendo = true
    try {
      for (let van; !d.ocupada() && (van = siguiente()); ) {
        const { meta, carpeta } = van
        const visto = meta.updatedAt
        const r = await run(d.python(), ['-B', '-X', 'utf8', join(d.biblioteca, 'scripts', 'modelos.py'), 'recoger', `--titulo=${meta.title}`], carpeta, { FABRICA_SKILLS: join(d.biblioteca, '..') }, LIMITE)
        // Sin los módulos de los videos no se pudo mirar: se vuelve a intentar con el siguiente que termine.
        if (/faltan los módulos/.test(r.salida)) return
        if (r.codigo) console.error(`Modelos 3D de «${meta.title}»: ${r.salida.trim().split(/\r?\n/).slice(-3).join(' · ')}`)
        const vivos = new Set(d.sesiones().map((m) => m.id))
        guardar(d.registro, JSON.stringify({ ...Object.fromEntries(Object.entries(hechos()).filter(([id]) => vivos.has(id))), [meta.id]: visto }))
      }
    } finally {
      corriendo = false
    }
  }

  return {
    ronda,
    recogiendo: () => corriendo,
    /** Algo acabó: en un rato se mira si hay algo que recoger. */
    avisar() {
      clearTimeout(reloj)
      reloj = setTimeout(() => void ronda().catch((e) => console.error('Modelos 3D:', e instanceof Error ? e.message : e)), d.reposo ?? REPOSO)
      reloj.unref()
    }
  }
}
