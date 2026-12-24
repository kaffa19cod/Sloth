import { esDeEstudio } from '../../shared/etapas.ts'
import type { AvanceCorto, Card, SessionMeta } from '../../shared/types.ts'

/** Cuánto puede llevar quieto un video que te espera y seguir en la mesa: uno de hace un mes ya no es lo de hoy. */
const RECIENTE = 14 * 86400_000

export type Reparto = { esperan: SessionMeta[]; haciendo: SessionMeta[]; cola: SessionMeta[]; todos: SessionMeta[] }

/** Los hilos sin archivar, repartidos. `sinVer`: si terminó su turno y aún no lo abres. */
export function repartir(sessions: SessionMeta[], cards: Card[], avances: Record<string, AvanceCorto>, sinVer: (s: SessionMeta) => boolean, ahora = Date.now()): Reparto {
  const deVideo = new Set(cards.filter(esDeEstudio).map((c) => c.id))
  const r: Reparto = { esperan: [], haciendo: [], cola: [], todos: [] }
  for (const s of sessions) {
    if (s.archived) continue
    r.todos.push(s)
    if (!deVideo.has(s.cardId)) continue
    if (s.pendiente) r.cola.push(s)
    else if (s.running || s.background?.length) r.haciendo.push(s)
    else if (ahora - s.updatedAt < RECIENTE && (avances[s.id]?.espera || sinVer(s))) r.esperan.push(s)
  }
  return r
}
