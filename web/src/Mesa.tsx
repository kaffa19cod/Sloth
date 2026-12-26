import { useEffect, useState } from 'react'
import type { Card, Previa, SessionMeta, VideosDeTodos } from '../../shared/types'
import { VENTA } from '../../shared/venta'
import { api } from './api'
import { Icon } from './Composer'
import type { NombreIcono } from './Iconos'
import { portadaDe, useVideosDeTodos } from './MisVideos'
import { rutaRedes } from './redes-ruta'
import type { Reparto } from './reparto'
import './Mesa.css'
import './ApartadosMesa.css'

/**
 * La mesa: el inicio de los temas que la llevan (`mesa` en `temas.ts`, Escritorio). Los videos van en montones de portadas y
 * cada montón abre su apartado, que sale en una ventana encima (`App.tsx`). Todo sale de lo que ya sabe la app (hilos, avances y videos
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
    <span className="cubierta">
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
        <Monton nombre="Haciéndose" icono="claqueta" cuenta={enCurso || 'Nada por ahora'} tapas={deHilos([...haciendo, ...cola])} href={haciendo.length ? '#/marcha/haciendo' : '#/marcha/cola'} />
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
