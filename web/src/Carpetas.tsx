import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import type { Card, SessionMeta } from '../../shared/types'
import { VENTA } from '../../shared/venta'
import { Icono } from './Iconos'
import { Portada, usePortadas } from './Mesa'
import { rutaRedes } from './redes-ruta'
import type { Reparto } from './reparto'
import './Carpetas.css'

/**
 * La navegación de los temas con mesa (`Mesa.tsx`): cada apartado es la pestaña de una carpeta. La abierta se une a su
 * ventana, que toma su color (`data-carpeta` en `App`); las demás asoman detrás. Va todo en esa fila: el logo vuelve a la
 * mesa, «Videos» dice cuántos te esperan, «Chats» abre la lista con su buscador y «Crear video» trae tus borradores y
 * los estilos que más usas al pasar el ratón (o con la flecha abajo).
 */

export type Carpeta = 'crear' | 'videos' | 'estilos' | 'publicar' | 'ideas' | 'imagenes' | 'modelos3d' | 'comunidad' | 'chats' | 'opciones' | 'admin'

/** Los estilos que más usas, primero; los que nunca, como vienen. */
function masUsados(cards: Card[], sessions: SessionMeta[]) {
  const usos = new Map<string, number>()
  for (const s of sessions) usos.set(s.cardId, (usos.get(s.cardId) ?? 0) + 1)
  return cards.filter((c) => !c.archivado && c.etapas?.length).sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0)).slice(0, 5)
}

export function Carpetas({ abierta, chats, cards, sessions, reparto, borradores, avisosComunidad, faltaEstilo, esCreador, trabajando, connected, fallo, onNuevo, onChats }: {
  /** La del apartado donde estás; ninguna en la mesa. */
  abierta?: Carpeta
  /** Si la hoja «Tus chats» está abierta. */
  chats: boolean
  cards: Card[]
  sessions: SessionMeta[]
  reparto: Reparto
  borradores: { id: string; texto: string }[]
  avisosComunidad: number
  faltaEstilo: boolean
  esCreador: boolean
  trabajando: boolean
  connected: boolean
  fallo: string
  onNuevo(cardId?: string): void
  onChats(): void
}) {
  const esperan = reparto.esperan.length
  // Al abrir no hay conexión un instante: solo se dice si se pierde después.
  const [conecto, setConecto] = useState(false)
  useEffect(() => { if (connected) setConecto(true) }, [connected])
  const fila = useRef<HTMLElement>(null)
  // En una pantalla estrecha la fila se desplaza: la carpeta abierta queda siempre a la vista.
  // Con llaves: en Chrome nuevo `scrollIntoView` devuelve una promesa, y un efecto no puede devolver eso.
  useEffect(() => { fila.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [abierta])

  const pestana = (id: Carpeta, texto: string, href: string, extra?: React.ReactNode, titulo?: string) => (
    <a key={id} className="carpeta" data-carpeta={id} href={href} title={titulo} aria-current={abierta === id ? 'page' : undefined}><span>{texto}</span>{extra}</a>
  )
  return (
    <header className="carpetas">
      <a className="carpetas-logo" href="#/" aria-label="La Fábrica, volver a la mesa" title="Volver a la mesa"><img src="/icon.svg" alt="" /><span>La Fábrica</span></a>
      <nav ref={fila} aria-label="Navegación principal">
        {pestana('videos', 'Videos', '#/mis-videos', esperan > 0 ? <em aria-label={esperan === 1 ? 'uno te espera' : `${esperan} te esperan`}>{esperan}</em> : trabajando ? <i className="dot running" /> : null, esperan ? (esperan === 1 ? '1 video te espera' : `${esperan} videos te esperan`) : trabajando ? 'Se está haciendo un video' : undefined)}
        {pestana('estilos', 'Estilos', '#/estilos')}
        {pestana('publicar', 'Publicar', rutaRedes('publicaciones'))}
        {!VENTA && pestana('ideas', 'Ideas', rutaRedes('ideas'))}
        {pestana('imagenes', 'Imágenes', '#/imagenes')}
        {pestana('modelos3d', 'Modelos 3D', '#/modelos-3d')}
        {pestana('comunidad', 'Comunidad', '#/comunidad', avisosComunidad > 0 || faltaEstilo ? <em>{avisosComunidad || '!'}</em> : null, faltaEstilo ? 'A un estilo tuyo le falta algo para estar en la tienda' : undefined)}
        <button className="carpeta" data-carpeta="chats" aria-expanded={chats} onClick={onChats} title="Buscar y abrir tus chats (Ctrl+K)"><span>Chats</span></button>
        {pestana('opciones', 'Opciones', '#/opciones')}
        {esCreador && pestana('admin', 'Administrador', '#/admin')}
      </nav>
      <Crear activa={abierta === 'crear'} {...{ cards, sessions, borradores, onNuevo }} />
      {(fallo || (conecto && !connected)) && <span className="carpetas-fallo" role="status">{fallo || 'Reconectando…'}</span>}
    </header>
  )
}

/** «Crear video»: el clic va directo; al pasar el ratón enseña lo que dejaste a medias y tus estilos de siempre. */
function Crear({ activa, cards, sessions, borradores, onNuevo }: { activa: boolean; cards: Card[]; sessions: SessionMeta[]; borradores: { id: string; texto: string }[]; onNuevo(cardId?: string): void }) {
  const [abierto, setAbierto] = useState(false)
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const caja = useRef<HTMLDivElement>(null)
  const { deCard } = usePortadas(cards, null)
  const luego = (si: boolean, ms: number) => {
    clearTimeout(espera.current)
    espera.current = setTimeout(() => setAbierto(si), ms)
  }
  const cerrar = () => (clearTimeout(espera.current), setAbierto(false))
  useEffect(() => () => clearTimeout(espera.current), [])
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => !caja.current?.contains(e.target as Node) && cerrar()
    addEventListener('hashchange', cerrar)
    addEventListener('pointerdown', fuera)
    return () => (removeEventListener('hashchange', cerrar), removeEventListener('pointerdown', fuera))
  }, [abierto])
  function tecla(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' && !abierto) {
      e.preventDefault()
      setAbierto(true)
      requestAnimationFrame(() => caja.current?.querySelector<HTMLElement>('.crear-menu :is(a, button)')?.focus())
    }
    if (e.key === 'Escape' && abierto) {
      e.preventDefault()
      e.stopPropagation()
      cerrar()
      caja.current?.querySelector<HTMLElement>('.carpeta')?.focus()
    }
  }
  return (
    <div className="carpetas-crear" ref={caja} onKeyDown={tecla} onPointerEnter={(e) => e.pointerType === 'mouse' && luego(true, 220)} onPointerLeave={(e) => e.pointerType === 'mouse' && luego(false, 200)}>
      <button className="carpeta" data-carpeta="crear" aria-current={activa ? 'page' : undefined} onClick={() => (cerrar(), onNuevo())}><Icono de="mas" /><span>Crear video</span></button>
      {abierto && (
        <div className="crear-menu">
          {borradores.length > 0 && <strong>Lo que dejaste a medias</strong>}
          {borradores.slice(0, 3).map((b) => <a key={b.id} href={`#/d/${b.id}`}><Icono de="lapiz" /><span>{b.texto}</span></a>)}
          <strong>Empieza con un estilo</strong>
          <div>
            {masUsados(cards, sessions).map((c) => (
              <button key={c.id} onClick={() => (cerrar(), onNuevo(c.id))} title={c.description}><Portada src={deCard(c)} icono={c.icon} /><span>{c.title}</span></button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
