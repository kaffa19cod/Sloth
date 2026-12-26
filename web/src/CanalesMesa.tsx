import { type ReactNode, useMemo, useState } from 'react'
import type { Card, SessionMeta } from '../../shared/types'
import { useCanales } from './Canales'
import { agrupar } from './categorias'
import { Icono } from './Iconos'
import { Portada, usePortadas } from './Mesa'
import './CanalesMesa.css'

/**
 * Tus canales y tus estilos a la vista, encima de los videos: en «Mis videos» y en «Publicar» con mesa. Cada canal es una
 * tarjeta de su color con lo que tiene; cada estilo, su portada y cuántos. El canal elegido es el mismo en las dos.
 */

/** El «canal» de los videos que no tienen, o de uno que ya borraste. */
export const SIN_CANAL = '-'
let visto = ''

export function useCanalesDeVideos(sessions: SessionMeta[]) {
  const lista = useCanales()?.canales
  const canales = useMemo(() => (lista ?? []).map((c, i) => ({ ...c, nombre: c.nombre || 'Sin nombre', tono: i % 5 })), [lista])
  const deSesion = useMemo(() => new Map(sessions.map((s) => [s.id, s.canal])), [sessions])
  const [elegido, setElegido] = useState(visto)
  const deHilo = (hilo?: string) => {
    const id = hilo && deSesion.get(hilo)
    return id && canales.some((c) => c.id === id) ? id : SIN_CANAL
  }
  return {
    canales, deHilo,
    canal: (id: string) => canales.find((c) => c.id === id),
    /** El que miras: vacío, todos. */
    valor: canales.length && (elegido === SIN_CANAL || canales.some((c) => c.id === elegido)) ? elegido : '',
    elegir: (id: string) => setElegido((visto = id))
  }
}
export type CanalesDeVideos = ReturnType<typeof useCanalesDeVideos>

/** El nombre del canal, con su color: en las tarjetas de los videos. */
export function EtiquetaCanal({ de, hilo }: { de: CanalesDeVideos; hilo?: string }) {
  const c = de.canal(de.deHilo(hilo))
  return c ? <span className="canal-etiqueta" data-tono={c.tono}>{c.nombre}</span> : null
}

/** Una tarjeta por canal. `cuenta` dice lo suyo: la cifra que importa ahí, el resto y si algo te espera. */
export function TarjetasCanal({ de, cuenta }: { de: CanalesDeVideos; cuenta(canal: string): { fuerte: ReactNode; resto?: string; esperan?: number; hay: boolean } }) {
  const { canales, valor, elegir } = de
  if (!canales.length) return <a className="canal-primero" href="#/opciones/canales"><Icono de="mas" /><span><strong>Crea tus canales</strong> y aquí verás los videos de cada uno por separado.</span></a>
  const una = (id: string, nombre: string, tono?: number) => {
    const { fuerte, resto, esperan, hay } = cuenta(id)
    if (id === SIN_CANAL && !hay) return null
    return (
      <button key={id} className="canal-carta" data-tono={tono} aria-pressed={valor === id} onClick={() => elegir(id)}>
        <strong>{nombre}{!!esperan && <em title={esperan === 1 ? '1 te espera' : `${esperan} te esperan`}>{esperan}</em>}</strong>
        <b>{fuerte}</b>
        <small>{resto}</small>
      </button>
    )
  }
  return (
    <nav className="canales-cartas" aria-label="Tus canales">
      {una('', 'Todos los canales')}
      {canales.map((c) => una(c.id, c.nombre, c.tono))}
      {una(SIN_CANAL, 'Sin canal')}
      <a className="canales-editar" href="#/opciones/canales" title="Añadir un canal o cambiar su nombre, sus redes y su voz"><Icono de="ajustes" /><span>Editar canales</span></a>
    </nav>
  )
}

const A_LA_VISTA = 5
/** Los estilos con videos, los que más usas primero. «Ver todos» los abre por grupo (`categorias.ts`). */
export function TiraEstilos({ cards, cuantos, valor, onCambio }: { cards: Card[]; cuantos: Map<string, number>; valor?: string; onCambio(id?: string): void }) {
  const [abierta, setAbierta] = useState(false)
  const { deCard } = usePortadas(cards, null)
  const con = cards.filter((c) => cuantos.get(c.id) || c.id === valor).sort((a, b) => (cuantos.get(b.id) ?? 0) - (cuantos.get(a.id) ?? 0))
  if (con.length < 2 && !valor) return null
  // El elegido desde «Ver todos» pasa al frente: si no, al cerrarla no se vería.
  const i = con.findIndex((c) => c.id === valor)
  const cortos = (i >= A_LA_VISTA ? [con[i], ...con.filter((_, j) => j !== i)] : con).slice(0, A_LA_VISTA)
  const ficha = (c: Card) => (
    <button key={c.id} className="estilo-ficha" aria-pressed={valor === c.id} title={c.title} onClick={() => (setAbierta(false), onCambio(valor === c.id ? undefined : c.id))}>
      <Portada src={deCard(c)} icono={c.icon} /><span>{c.title}</span><b>{cuantos.get(c.id) ?? 0}</b>
    </button>
  )
  return (
    <div className="estilos-tira" role="group" aria-label="Tus estilos">
      {abierta ? (
        <div className="estilos-tira-grupos">
          {agrupar(con).map((g) => <section key={g.id}><h3>{g.nombre} <b>{g.subs.flatMap((s) => s.cards).reduce((n, c) => n + (cuantos.get(c.id) ?? 0), 0)}</b></h3><div>{g.subs.flatMap((s) => s.cards).map(ficha)}</div></section>)}
        </div>
      ) : (
        <div className="estilos-tira-fila">
          {cortos.map(ficha)}
        </div>
      )}
      {(con.length > A_LA_VISTA || abierta) && <button className="estilos-tira-mas" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? 'Ver menos' : `Ver los ${con.length} estilos`}</button>}
    </div>
  )
}

/** A dónde va «Nuevo video» desde aquí: con el estilo que miras y, si miras un canal, ya puesto para él. */
export function NuevoDesde({ de, estilo }: { de: CanalesDeVideos; estilo?: string }) {
  const c = de.canal(de.valor)
  return (
    <a className="boton fuerte" href={`#/new${estilo ? `/${estilo}` : ''}`} onClick={() => c && localStorage.setItem('canal', JSON.stringify(c.id))}>
      <Icono de="mas" /> {c ? `Nuevo video para ${c.nombre}` : 'Nuevo video'}
    </a>
  )
}
