import { type ReactNode, useEffect, useRef, useState } from 'react'
import { NUEVO_ESTILO } from '../../shared/crear-estilo'
import type { Card, SessionMeta } from '../../shared/types'
import { VENTA } from '../../shared/venta'
import { api } from './api'
import { Picker, SOLTAR_EVENT } from './Composer'
import { ImportarEstilo } from './Estilos'
import { Icono, type NombreIcono } from './Iconos'
import { Portada, usePortadas } from './Mesa'
import { rutaRedes } from './redes-ruta'
import { CampoNombre } from './Renombrar'
import './Crear.css'

/**
 * «Nuevo video», en los temas con mesa: a un lado el estilo elegido con su portada y el formulario; al otro, los demás
 * estilos en miniatura. Solo es la cara: lo que se elige y lo que se manda lo lleva `NewSession` (`HiloNuevo.tsx`), igual
 * que en los demás temas, y el campo es su `Composer`.
 */

/** De qué parte el video. Cambia lo que pide el campo y, con un guion ya escrito, le dice al agente que no lo reescriba. */
export const ENTRADAS = {
  idea: { nombre: 'Una idea', icono: 'foco', pide: '¿De qué trata?', ejemplo: 'Escribe tu idea en una frase' },
  guion: { nombre: 'Un guion', icono: 'lapiz', pide: 'Pega tu guion', ejemplo: 'Pega aquí el texto y se queda tal cual' },
  enlace: { nombre: 'Un enlace', icono: 'globo', pide: 'Pega el enlace', ejemplo: 'La noticia, el video o la página de donde sale la idea' },
  foto: { nombre: 'Una foto', icono: 'imagen', pide: '¿Qué hacemos con tu foto?', ejemplo: 'Suelta la foto aquí y cuenta qué quieres que pase' }
} as const satisfies Record<string, { nombre: string; icono: NombreIcono; pide: string; ejemplo: string }>
export type Entrada = keyof typeof ENTRADAS

export type AccionesEstilo = { elegir(c: Card): void; duplicar(c: Card): void; archivar(c: Card): void; borrar(c: Card): void; compartir(c: Card): void; foto(c: Card, archivo: File | null): void }

export function Crear({ card, cards, sessions, entrada, onEntrada, acciones, fallo, videos, aviso, pie, children }: {
  card: Card
  cards: Card[]
  sessions: SessionMeta[]
  entrada: Entrada
  onEntrada(e: Entrada): void
  acciones: AccionesEstilo
  fallo: string
  /** Cuántos videos hay de este estilo. */
  videos: number
  /** Antes del campo: qué falta para poder mandar. */
  aviso?: ReactNode
  /** Debajo del botón: la guía del estilo y lo que se sabe de él. */
  pie?: ReactNode
  /** El campo con sus opciones y su botón. */
  children: ReactNode
}) {
  const { deCard } = usePortadas(cards, null)
  const [renombrando, setRenombrando] = useState(false)
  const eligeFoto = useRef<HTMLInputElement>(null)
  const adjunta = useRef<HTMLInputElement>(null)
  const nuevo = card.id === NUEVO_ESTILO
  const deVideo = !!card.etapas?.length && !nuevo
  const orden = [...cards].sort((a, b) => Number(b.id !== NUEVO_ESTILO && !!deCard(b)) - Number(a.id !== NUEVO_ESTILO && !!deCard(a)))
  // El estilo con el que llegas puede quedar más abajo en la lista: se ve al abrir, sin cambiarlo de sitio.
  const minis = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const elegido = minis.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (elegido && minis.current) minis.current.scrollTop = elegido.offsetTop - minis.current.offsetTop - 12
  }, [cards.length])
  const enUso = new Set(sessions.flatMap((s) => (s.running ? [s.cardId] : [])))
  function hacer(que: string) {
    if (que === 'videos') location.hash = `/mis-videos/${card.id}`
    if (que === 'nombre') setRenombrando(true)
    if (que === 'foto') eligeFoto.current?.click()
    if (que === 'sin-foto') acciones.foto(card, null)
    if (que === 'compartir') acciones.compartir(card)
    if (que === 'duplicar') acciones.duplicar(card)
    if (que === 'archivar') acciones.archivar(card)
    if (que === 'borrar') acciones.borrar(card)
  }
  const opcion = (value: string, label: string) => ({ value, label })
  return (
    <div className="crear">
      <header className="ventana-cabeza">
        <h1>{nuevo ? 'Nuevo estilo' : deVideo ? 'Nuevo video' : 'Nuevo chat'}</h1>
        {deVideo && (
          <div className="chips" role="radiogroup" aria-label="De qué parte el video">
            {(Object.keys(ENTRADAS) as Entrada[]).map((e) => (
              <button key={e} role="radio" aria-checked={entrada === e} className="chip-mesa" onClick={() => (onEntrada(e), e === 'foto' && adjunta.current?.click())}>
                {ENTRADAS[e].nombre}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="crear-cuerpo">
        <section className="crear-ficha" aria-label={`Tu video con ${card.title}`}>
          <Portada src={nuevo ? undefined : deCard(card)} icono={card.icon} />
          <div className="crear-form">
            <div className="crear-nombre">
              {renombrando ? (
                <CampoNombre key={card.id} actual={card.title} etiqueta="Nombre del estilo" maximo={60} guardar={(titulo) => api(`/api/cards/${card.id}/nombre`, { titulo })} onListo={() => setRenombrando(false)} />
              ) : (
                <h2>{card.title}{card.version && <small title={`Versión ${card.version} de este estilo`}>v{card.version}</small>}</h2>
              )}
              {!nuevo && (
                <Picker
                  className="crear-mas"
                  label="Este estilo"
                  etiqueta="Qué hacer con este estilo"
                  value=""
                  abajo
                  flotante
                  groups={[{
                    label: card.title,
                    options: [
                      ...(videos ? [opcion('videos', `Ver sus videos (${videos})`)] : []),
                      opcion('nombre', 'Cambiarle el nombre'),
                      opcion('foto', card.foto ? 'Cambiar su portada' : 'Ponerle una portada'),
                      ...(card.foto ? [opcion('sin-foto', 'Quitar su portada')] : []),
                      ...(card.tuya ? [opcion('compartir', 'Compartirlo')] : []),
                      ...(VENTA ? [] : [opcion('duplicar', 'Hacer una copia')]),
                      opcion('archivar', 'Archivarlo'),
                      ...(!VENTA || card.tuya ? [opcion('borrar', 'Eliminarlo')] : [])
                    ]
                  }]}
                  onChange={hacer}
                />
              )}
            </div>
            <p className="crear-que">{card.description}</p>
            {aviso}
            <div className="crear-pide">
              <strong>{nuevo ? '¿Cómo lo quieres?' : deVideo ? ENTRADAS[entrada].pide : '¿Qué necesitas?'}</strong>
              {deVideo && !VENTA && <a href={rutaRedes('ideas')}><Icono de="foco" /> Dame una idea</a>}
            </div>
            {children}
            {pie}
          </div>
        </section>
        <section className="crear-estilos" aria-label="Cambia el estilo">
          <header>
            <h2>Cambia el estilo</h2>
            <ImportarEstilo />
          </header>
          {fallo && <p className="bad small" role="alert">{fallo}</p>}
          <div className="crear-minis" ref={minis}>
            {orden.map((c) => (
              <button key={c.id} className="crear-mini" aria-pressed={c.id === card.id} title={c.description} onClick={() => acciones.elegir(c)}>
                <Portada src={c.id === NUEVO_ESTILO ? undefined : deCard(c)} icono={c.id === NUEVO_ESTILO ? 'mas' : c.icon} />
                <span>{enUso.has(c.id) && <i className="dot running" title="Trabajando" />}{c.title}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      <input ref={eligeFoto} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => {
        const archivo = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (archivo) acciones.foto(card, archivo)
      }} />
      {/* La foto de «Una foto» entra al mensaje como si se hubiera soltado en él. */}
      <input ref={adjunta} type="file" accept="image/*" multiple hidden onChange={(e) => {
        const files = [...(e.currentTarget.files ?? [])]
        e.currentTarget.value = ''
        if (files.length) dispatchEvent(new CustomEvent(SOLTAR_EVENT, { detail: { files, texto: '' } }))
      }} />
    </div>
  )
}
