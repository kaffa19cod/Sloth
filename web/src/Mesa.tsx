import { type MouseEvent, useEffect, useState } from 'react'
import type { AvanceCorto, Card, Previa, SessionMeta, VideosDeTodos } from '../../shared/types'
import { VENTA } from '../../shared/venta'
import { api } from './api'
import { vistaDeVideo } from './Barra'
import { Icon } from './Composer'
import { Icono, type NombreIcono } from './Iconos'
import { cuando, portadaDe, useVideosDeTodos } from './MisVideos'
import { rutaRedes } from './redes-ruta'
import type { Reparto } from './reparto'
import './Mesa.css'

/**
 * La mesa: el inicio de los temas que la llevan (`mesa` en `temas.ts`, Escritorio). Los videos van en montones de portadas y
 * cada montón abre su apartado, que sale en una ventana encima (`App.tsx`). Aquí también, «En marcha»: los videos que te
 * esperan, los que se hacen y todos los hilos, con su portada. Todo sale de lo que ya sabe la app (hilos, avances y videos
 * terminados): la mesa no guarda nada propio. La barra de abajo y la cabecera van en `Dock.tsx`.
 */

let previas: Record<string, Previa> = {}
/** De dónde sale la portada de cada hilo: su video terminado, la foto de su estilo o el último video de ese estilo. */
export function usePortadas(cards: Card[], todos: VideosDeTodos | null, activo = true) {
  const [deEstilos, setDeEstilos] = useState(previas)
  const ultimo = todos?.videos[0]?.src
  useEffect(() => {
    if (!activo) return
    let vivo = true
    api<Record<string, Previa>>('/api/previas').then((p) => vivo && setDeEstilos((previas = p ?? {})), () => {})
    return () => { vivo = false }
  }, [ultimo, activo])
  const deCard = (c?: Card) => (c ? (c.foto ?? deEstilos[c.id]?.cuadro ?? c.cambio?.comparacion?.ahora?.portada) : undefined)
  const deHilo = (s: SessionMeta) => {
    const video = todos?.videos.find((v) => v.sessionId === s.id)
    return video ? portadaDe(video) : deCard(cards.find((c) => c.id === s.cardId))
  }
  return { deCard, deHilo }
}

/** Una portada vertical; sin imagen (o si no carga), un papel con su icono. */
export function Portada({ src, icono }: { src?: string; icono?: string }) {
  const [rota, setRota] = useState('')
  return (
    <span className="portada">
      {src && rota !== src ? <img src={src} alt="" decoding="async" draggable={false} onError={() => setRota(src)} /> : <Icon icon={icono ?? 'video'} />}
    </span>
  )
}

type Tapa = { src?: string; icono?: string }

/** Un montón: hasta tres portadas, que se abren en abanico al pasar. Vacío, un solo papel con su icono. */
function Monton({ nombre, cuenta, tapas, icono, href }: { nombre: string; cuenta: string; tapas: Tapa[]; icono: NombreIcono; href: string }) {
  const tres = tapas.slice(0, 3).reverse()
  return (
    <a className={`monton${tapas.length ? '' : ' vacio'}`} href={href}>
      <span className="monton-pila">
        {tres.length ? tres.map((t, i) => <Portada key={i} {...t} />) : <Portada icono={icono} />}
      </span>
      <strong>{nombre}</strong>
      <span className="monton-cuenta">{cuenta}</span>
    </a>
  )
}

const cuantos = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`)

export function Mesa({ cards, sessions, reparto, detras, connected }: { cards: Card[]; sessions: SessionMeta[]; reparto: Reparto; detras: boolean; connected: boolean }) {
  const { todos } = useVideosDeTodos(cards, sessions, !detras)
  const { deCard, deHilo } = usePortadas(cards, todos)
  const iconoDe = (id: string) => cards.find((c) => c.id === id)?.icon
  const { esperan, haciendo, cola } = reparto
  const listos = (todos?.videos ?? []).filter((v) => !todos?.aMano?.includes(v.ruta) && !todos?.redes?.programados?.includes(v.ruta))
  const estilos = cards.filter((c) => !c.archivado && c.etapas?.length)
  const conPortada = [...estilos].sort((a, b) => Number(!!deCard(b)) - Number(!!deCard(a)))
  const deHilos = (hilos: SessionMeta[]): Tapa[] => hilos.slice(0, 3).map((s) => ({ src: deHilo(s), icono: iconoDe(s.cardId) }))
  const enCurso = [haciendo.length && cuantos(haciendo.length, 'en marcha', 'en marcha'), cola.length && cuantos(cola.length, 'en cola', 'en cola')].filter(Boolean).join(' y ')
  return (
    <section className={`mesa${detras ? ' detras' : ''}`} inert={detras} aria-label="Mesa">
      <header className="mesa-titulo">
        <h1>{!connected ? 'Abriendo La Fábrica' : esperan.length ? cuantos(esperan.length, 'video te espera', 'videos te esperan') : 'Todo al día'}</h1>
        <p>{!connected ? 'Un momento.' : esperan.length ? 'Ábrelos para revisarlos, o empieza uno nuevo.' : 'Empieza un video nuevo cuando quieras.'}</p>
      </header>
      <div className="montones">
        <Monton nombre="Te esperan" icono="palomita" cuenta={esperan.length ? cuantos(esperan.length, 'por revisar', 'por revisar') : 'Nada por ahora'} tapas={deHilos(esperan)} href={esperan.length === 1 ? `#/s/${esperan[0].id}` : '#/marcha/esperan'} />
        <Monton nombre="Haciéndose" icono="claqueta" cuenta={enCurso || 'Nada por ahora'} tapas={deHilos([...haciendo, ...cola])} href="#/marcha/haciendo" />
        <Monton nombre="Listos para subir" icono="subir" cuenta={!todos ? 'Buscando' : listos.length ? cuantos(listos.length, 'video', 'videos') : 'Nada por ahora'} tapas={listos.slice(0, 3).map((v) => ({ src: portadaDe(v), icono: iconoDe(v.cardId) }))} href={rutaRedes('publicaciones')} />
        <Monton nombre="Estilos" icono="claqueta" cuenta={cuantos(estilos.length, 'estilo', 'estilos')} tapas={conPortada.slice(0, 3).map((c) => ({ src: deCard(c), icono: c.icon }))} href="#/estilos" />
        {VENTA ? (
          <Monton nombre="Comunidad" icono="personas" cuenta="Estilos de otras personas" tapas={[{ icono: 'personas' }, { icono: 'regalo' }, { icono: 'megafono' }]} href="#/comunidad" />
        ) : (
          <Monton nombre="Ideas" icono="foco" cuenta="Para tus canales" tapas={[{ icono: 'foco' }, { icono: 'radar' }, { icono: 'pizarra' }]} href={rutaRedes('ideas')} />
        )}
      </div>
    </section>
  )
}

export const VISTAS_MARCHA = { esperan: 'Te esperan', haciendo: 'Haciéndose', todos: 'Todos' } as const
export type VistaMarcha = keyof typeof VISTAS_MARCHA
export const vistaMarcha = (id?: string): VistaMarcha => (id && Object.hasOwn(VISTAS_MARCHA, id) ? (id as VistaMarcha) : 'todos')

const VACIOS: Record<VistaMarcha, [string, string]> = {
  esperan: ['Nada te espera', 'Cuando un video necesite tu voz o tu visto bueno, saldrá aquí.'],
  haciendo: ['No se está haciendo ningún video', 'Empieza uno con Crear y lo verás avanzar aquí.'],
  todos: ['Aún no hay nada en marcha', 'Empieza tu primer video con Crear.']
}

const TITULOS: Record<VistaMarcha, string> = { esperan: 'Te esperan', haciendo: 'Haciéndose', todos: 'Todos tus chats' }

/** «En marcha»: los hilos con su portada y en qué van. El clic derecho abre el mismo menú que en la lista de chats. */
export function EnMarcha({ vista, reparto, cards, sessions, avances, sinVer, onMenu, onChats }: {
  vista: VistaMarcha
  reparto: Reparto
  cards: Card[]
  sessions: SessionMeta[]
  avances: Record<string, AvanceCorto>
  sinVer(s: SessionMeta): boolean
  onMenu(s: SessionMeta, e: MouseEvent): void
  onChats(): void
}) {
  const { todos } = useVideosDeTodos(cards, sessions)
  const { deHilo } = usePortadas(cards, todos)
  const [hasta, setHasta] = useState(60)
  useEffect(() => setHasta(60), [vista])
  const listas: Record<VistaMarcha, SessionMeta[]> = { esperan: reparto.esperan, haciendo: [...reparto.haciendo, ...reparto.cola], todos: reparto.todos }
  const hilos = listas[vista]
  return (
    <section className="marcha">
      <header className="marcha-cabeza">
        <h1>{TITULOS[vista]}</h1>
        <button className="boton" onClick={onChats}><Icono de="hilo" /> Lista de chats</button>
      </header>
      <nav className="marcha-vistas" aria-label="Qué videos ver">
        {(Object.keys(VISTAS_MARCHA) as VistaMarcha[]).map((v) => (
          <a key={v} href={`#/marcha/${v}`} aria-current={v === vista ? 'page' : undefined}>{VISTAS_MARCHA[v]} <span className="cuantos">{listas[v].length}</span></a>
        ))}
      </nav>
      {hilos.length ? (
        <ul className="marcha-lista">
          {hilos.slice(0, hasta).map((s) => {
            const card = cards.find((c) => c.id === s.cardId)
            const avance = vistaDeVideo(s, avances[s.id])
            const trabaja = s.running || !!s.background?.length
            const estado = s.pendiente ? (s.lote?.pausa ? 'En pausa' : 'En cola') : avance?.texto ?? (trabaja ? 'Trabajando' : sinVer(s) ? 'Terminó, ábrelo' : cuando(s.updatedAt))
            return (
              <li key={s.id}>
                <a className={`ficha ${trabaja ? 'viva' : (avance?.clase ?? '')}`} href={`#/s/${s.id}`} title={avance?.title} onContextMenu={(e) => (e.preventDefault(), onMenu(s, e))}>
                  <Portada src={deHilo(s)} icono={card?.icon ?? 'hilo'} />
                  <span className="ficha-texto">
                    <strong>{s.title}</strong>
                    {card && <span className="ficha-estilo">{card.title}</span>}
                    <span className="ficha-estado">{trabaja && <i className="dot running" />}{estado}</span>
                    {avance && avance.parte < 1 && <span className="avance-barra"><span style={{ width: `${avance.parte * 100}%` }} /></span>}
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="mis-vacio" role="status"><Icono de={vista === 'esperan' ? 'palomita' : 'claqueta'} /><strong>{VACIOS[vista][0]}</strong><p>{VACIOS[vista][1]}</p></div>
      )}
      {hilos.length > hasta && <button className="boton marcha-mas" onClick={() => setHasta(hasta + 60)}>Ver más ({hilos.length - hasta})</button>}
    </section>
  )
}
