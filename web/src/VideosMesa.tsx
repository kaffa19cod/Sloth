import type { MouseEvent } from 'react'
import type { AvanceCorto, Card, Fase, SessionMeta, VideosDeTodos } from '../../shared/types'
import { vistaDeVideo } from './Barra'
import { Icono } from './Iconos'
import { Portada, usePortadas } from './Mesa'
import { cuando } from './MisVideos'
import type { Reparto } from './reparto'
import './VideosMesa.css'

/**
 * Lo que «Mis videos» enseña además con mesa: los videos que aún no terminan, que en los demás temas van en la barra
 * lateral. Los que te esperan, con el botón de lo que toca; los que se hacen y los de la cola, con su portada y cómo van.
 */

export const VISTAS_MARCHA = { esperan: 'Te esperan', haciendo: 'Haciéndose', cola: 'En cola' } as const
export type VistaMarcha = keyof typeof VISTAS_MARCHA
export const vistaMarcha = (id?: string): VistaMarcha => (id && Object.hasOwn(VISTAS_MARCHA, id) ? (id as VistaMarcha) : 'esperan')

/** Lo que `App` sabe de los hilos y «Mis videos» necesita. */
export type EnMarcha = {
  vista?: VistaMarcha
  reparto: Reparto
  avances: Record<string, AvanceCorto>
  onMenu(s: SessionMeta, e: MouseEvent): void
}

const TOCA: Record<Fase, [string, string]> = {
  idea: ['Falta que elijas la idea.', 'Ver la idea'],
  guion: ['El guion está listo para leerlo.', 'Leer el guion'],
  sonido: ['Falta decidir la voz.', 'Escuchar la voz'],
  video: ['Las escenas están para verlas.', 'Ver el video'],
  entrega: ['Está terminado.', 'Ver cómo quedó']
}

const VACIOS: Record<VistaMarcha, [string, string]> = {
  esperan: ['Nada te espera', 'Cuando un video necesite tu voz o tu visto bueno, saldrá aquí.'],
  haciendo: ['No se está haciendo ningún video', 'Empieza uno con Crear y lo verás avanzar aquí.'],
  cola: ['No hay videos en cola', 'Los que mandes «En cola» esperan aquí su turno.']
}

/** «Te esperan a ti»: cada video con lo que le falta de tu parte y su botón. */
export function TeEsperan({ hilos, cards, todos, avances, onMenu }: { hilos: SessionMeta[]; cards: Card[]; todos: VideosDeTodos | null } & Pick<EnMarcha, 'avances' | 'onMenu'>) {
  const { deHilo } = usePortadas(cards, todos)
  return (
    <ul className="esperas">
      {hilos.map((s) => {
        const card = cards.find((c) => c.id === s.cardId)
        const a = avances[s.id]
        const [falta, boton] = a?.espera && a.fase ? TOCA[a.fase] : a?.total && !a.fase ? TOCA.entrega : ['Terminó su turno y te toca a ti.', 'Abrirlo']
        return (
          <li key={s.id} className="espera-video" onContextMenu={(e) => (e.preventDefault(), onMenu(s, e))}>
            <Portada src={deHilo(s)} icono={card?.icon} />
            <div>
              <strong title={s.title}>{s.title}</strong>
              <p>{falta}</p>
              <a className="boton fuerte" href={`#/s/${s.id}`} aria-label={`${boton}: ${s.title}`}>{boton}</a>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Los videos sin terminar, en la misma rejilla que los terminados: su portada, su nombre y en qué paso van. */
export function EnProceso({ hilos, cards, todos, avances, onMenu }: { hilos: SessionMeta[]; cards: Card[]; todos: VideosDeTodos | null } & Pick<EnMarcha, 'avances' | 'onMenu'>) {
  const { deHilo } = usePortadas(cards, todos)
  return (
    <div className="videos">
      {hilos.map((s) => {
        const avance = vistaDeVideo(s, avances[s.id])
        const trabaja = s.running || !!s.background?.length
        return (
          <a key={s.id} className="video-tile en-proceso" href={`#/s/${s.id}`} title={avance?.title ?? s.title} onContextMenu={(e) => (e.preventDefault(), onMenu(s, e))}>
            <Portada src={deHilo(s)} icono={cards.find((c) => c.id === s.cardId)?.icon} />
            <span className="video-titulo">{s.title}</span>
            <span className="avance-barra"><span style={{ width: `${(avance?.parte ?? 0) * 100}%` }} /></span>
            <span className="video-meta">{trabaja && <i className="dot running" />}{s.pendiente ? (s.lote?.pausa ? 'En pausa' : 'Espera su turno') : avance?.texto ?? (trabaja ? 'Trabajando' : cuando(s.updatedAt))}</span>
          </a>
        )
      })}
    </div>
  )
}

export function SinHilos({ vista }: { vista: VistaMarcha }) {
  return <div className="mis-vacio" role="status"><Icono de={vista === 'esperan' ? 'palomita' : 'claqueta'} /><strong>{VACIOS[vista][0]}</strong><p>{VACIOS[vista][1]}</p></div>
}
