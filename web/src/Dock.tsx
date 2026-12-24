import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import type { Card, SessionMeta } from '../../shared/types'
import { VENTA } from '../../shared/venta'
import { NUEVO_ESTILO } from '../../shared/crear-estilo'
import { Icono, type NombreIcono } from './Iconos'
import { Portada, usePortadas } from './Mesa'
import { SECCIONES } from './Opciones'
import { rutaRedes } from './redes-ruta'
import type { Reparto } from './reparto'

/**
 * La barra de abajo y la cabecera de los temas con mesa (`Mesa.tsx`): hacen lo que la barra lateral en los demás. Pasar el
 * ratón por un botón abre su menú, con sus apartados y, en Crear y Estilos, los que más usas; el clic va directo. Con el
 * teclado, flecha arriba abre el menú y Escape lo cierra. Con el dedo, «Más» es el único que abre menú.
 */

type Entrada = { icono: NombreIcono; texto: string; href?: string; al?(): void; cuenta?: number; aviso?: boolean }
type Boton = { id: string; texto: string; icono: NombreIcono; href?: string; menu?: Entrada[]; estilos?: string }

/** Los estilos que más usas, primero; los que nunca, como vienen. */
function masUsados(cards: Card[], sessions: SessionMeta[]) {
  const usos = new Map<string, number>()
  for (const s of sessions) usos.set(s.cardId, (usos.get(s.cardId) ?? 0) + 1)
  return cards.filter((c) => !c.archivado && c.etapas?.length).sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0)).slice(0, 5)
}

export function Dock({ activo, cards, sessions, reparto, borradores, avisosComunidad, faltaEstilo, esCreador, onNuevo, onChats }: {
  /** El botón de donde estás; ninguno en la mesa. */
  activo?: string
  cards: Card[]
  sessions: SessionMeta[]
  reparto: Reparto
  borradores: { id: string; texto: string }[]
  avisosComunidad: number
  faltaEstilo: boolean
  esCreador: boolean
  onNuevo(cardId?: string): void
  onChats(): void
}) {
  const [abierto, setAbierto] = useState<string | null>(null)
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const { deCard } = usePortadas(cards, null)
  const luego = (id: string | null, ms: number) => {
    clearTimeout(espera.current)
    espera.current = setTimeout(() => setAbierto(id), ms)
  }
  useEffect(() => () => clearTimeout(espera.current), [])
  useEffect(() => {
    if (!abierto) return
    const cerrar = () => setAbierto(null)
    const fuera = (e: PointerEvent) => !(e.target instanceof Element && e.target.closest('.dock')) && cerrar()
    addEventListener('hashchange', cerrar)
    addEventListener('pointerdown', fuera)
    return () => (removeEventListener('hashchange', cerrar), removeEventListener('pointerdown', fuera))
  }, [abierto])

  const comunidad = { icono: 'personas', texto: 'Comunidad', href: '#/comunidad', cuenta: avisosComunidad || undefined, aviso: faltaEstilo } as const
  const botones: Boton[] = [
    { id: 'mesa', texto: 'Mesa', icono: 'casa', href: '#/' },
    {
      id: 'videos', texto: 'Videos', icono: 'video', href: '#/mis-videos', menu: [
        { icono: 'palomita', texto: 'Te esperan', href: '#/marcha/esperan', cuenta: reparto.esperan.length },
        { icono: 'claqueta', texto: 'Haciéndose', href: '#/marcha/haciendo', cuenta: reparto.haciendo.length + reparto.cola.length },
        { icono: 'video', texto: 'Terminados', href: '#/mis-videos' },
        { icono: 'hilo', texto: 'Lista de chats', al: onChats }
      ]
    },
    {
      id: 'estilos', texto: 'Estilos', icono: 'claqueta', href: '#/estilos', estilos: 'Los que más usas', menu: [
        { icono: 'cuadricula', texto: 'Todos los estilos', href: '#/estilos' },
        { icono: 'mas', texto: 'Crear un estilo', al: () => onNuevo(NUEVO_ESTILO) },
        { icono: 'personas', texto: 'De la comunidad', href: '#/comunidad' }
      ]
    },
    {
      id: 'crear', texto: 'Crear', icono: 'mas', estilos: 'Empieza con un estilo', menu: [
        { icono: 'mas', texto: 'Video nuevo', al: () => onNuevo() },
        ...borradores.slice(0, 3).map((b) => ({ icono: 'lapiz', texto: b.texto, href: `#/d/${b.id}` }) as const)
      ]
    },
    {
      id: 'publicar', texto: 'Publicar', icono: 'subir', href: rutaRedes('publicaciones'), menu: [
        { icono: 'subir', texto: 'Listos para subir', href: rutaRedes('publicaciones') },
        { icono: 'calendario', texto: 'Calendario', href: rutaRedes('calendario') },
        { icono: 'bucle', texto: 'Piloto automático', href: rutaRedes('piloto') },
        { icono: 'compartir', texto: 'Cuentas conectadas', href: rutaRedes('cuentas') }
      ]
    },
    {
      id: 'recursos', texto: 'Recursos', icono: 'cubo', menu: [
        ...(VENTA ? [] : [{ icono: 'foco', texto: 'Ideas', href: rutaRedes('ideas') } as const]),
        { icono: 'imagen', texto: 'Imágenes', href: '#/imagenes' },
        { icono: 'cubo', texto: 'Modelos 3D', href: '#/modelos-3d' },
        { icono: 'microfono', texto: 'Voces', href: '#/opciones/creacion' },
        comunidad
      ]
    },
    {
      id: 'opciones', texto: 'Opciones', icono: 'ajustes', href: '#/opciones', menu: [
        ...SECCIONES.map(([id, texto, icono]) => ({ icono, texto, href: `#/opciones/${id}` })),
        ...(esCreador ? [{ icono: 'escudo', texto: 'Administrador', href: '#/admin' } as const] : [])
      ]
    }
  ]
  const usados = abierto ? masUsados(cards, sessions) : []

  function tecla(e: KeyboardEvent, b: Boton) {
    if (e.key === 'ArrowUp' && b.menu) {
      e.preventDefault()
      const caja = e.currentTarget
      setAbierto(b.id)
      requestAnimationFrame(() => caja.querySelector<HTMLElement>('.dock-menu :is(a, button)')?.focus())
    }
    if (e.key === 'Escape' && abierto) {
      e.preventDefault()
      e.stopPropagation()
      setAbierto(null)
      e.currentTarget.querySelector<HTMLElement>('.dock-boton')?.focus()
    }
  }

  return (
    <nav className="dock" aria-label="Navegación principal">
      {botones.map((b) => {
        const cara = <><Icono de={b.icono} /><span>{b.texto}</span></>
        const clase = `dock-boton${b.id === 'crear' ? ' principal' : ''}${activo === b.id ? ' on' : ''}`
        const actual = activo === b.id ? 'page' as const : undefined
        return (
          <div
            key={b.id}
            className="dock-sitio"
            data-id={b.id}
            onPointerEnter={(e) => e.pointerType === 'mouse' && luego(b.menu ? b.id : null, abierto ? 60 : 160)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && luego(null, 200)}
            onKeyDown={(e) => tecla(e, b)}
          >
            {b.href ? (
              <a className={clase} href={b.href} aria-current={actual}>{cara}</a>
            ) : b.id === 'crear' ? (
              <button className={clase} aria-current={actual} onClick={() => (setAbierto(null), clearTimeout(espera.current), onNuevo())}>{cara}</button>
            ) : (
              <button className={clase} aria-current={actual} aria-haspopup="true" aria-expanded={abierto === b.id} onClick={() => (clearTimeout(espera.current), setAbierto(b.id))}>{cara}</button>
            )}
            {b.id === 'recursos' && (avisosComunidad > 0 || faltaEstilo) && <i className="dock-punto" />}
            {b.menu && abierto === b.id && (
              <div className="dock-menu">
                <ul>
                  {b.menu.map((m, i) => {
                    const dentro = <><Icono de={m.icono} /><span>{m.texto}</span>{m.cuenta || m.aviso ? <em className={m.aviso ? 'falta' : ''}>{m.cuenta || '!'}</em> : null}</>
                    return <li key={i}>{m.href ? <a href={m.href} onClick={() => setAbierto(null)}>{dentro}</a> : <button onClick={() => (setAbierto(null), m.al?.())}>{dentro}</button>}</li>
                  })}
                </ul>
                {b.estilos && usados.length > 0 && (
                  <div className="dock-estilos">
                    <strong>{b.estilos}</strong>
                    <div>
                      {usados.map((c) => (
                        <button key={c.id} onClick={() => (setAbierto(null), onNuevo(c.id))} title={c.description}>
                          <Portada src={deCard(c)} icono={c.icon} /><span>{c.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}

/** Arriba: el logo, que vuelve a la mesa, y a la derecha buscar, los chats y lo que te espera. */
export function CabeceraMesa({ reparto, trabajando, connected, fallo, onBuscar, onChats }: { reparto: Reparto; trabajando: boolean; connected: boolean; fallo: string; onBuscar(): void; onChats(): void }) {
  const n = reparto.esperan.length
  // Al abrir no hay conexión un instante: solo se dice si se pierde después.
  const [conecto, setConecto] = useState(false)
  useEffect(() => { if (connected) setConecto(true) }, [connected])
  return (
    <header className="mesa-cabecera">
      <a className="brand" href="#/" aria-label="La Fábrica, volver a la mesa"><img src="/icon.svg" alt="" /><span>La Fábrica</span></a>
      <em className="mesa-beta" title="Una versión de prueba del diseño nuevo">Beta</em>
      <span className="spacer" />
      {(fallo || (conecto && !connected)) && <span className="mesa-fallo" role="status">{fallo || 'Reconectando…'}</span>}
      <button className="mesa-pildora" onClick={onBuscar} title="Buscar chats (Ctrl+K)"><Icono de="buscar" /><span>Buscar</span></button>
      <button className="mesa-pildora" onClick={onChats} title="Todos tus chats (Ctrl+B)"><Icono de="hilo" /><span>Chats</span>{trabajando && <i className="dot running" />}</button>
      <a className="mesa-pildora solo" href="#/marcha/esperan" aria-label={n === 1 ? '1 video te espera' : `${n} videos te esperan`} title="Lo que te espera"><Icono de="campana" />{n > 0 && <em>{n}</em>}</a>
    </header>
  )
}
