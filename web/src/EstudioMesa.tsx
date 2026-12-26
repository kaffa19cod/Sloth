import { type ReactNode, useMemo, useRef, useState } from 'react'
import type { Avance, Card, Fase, SessionMeta } from '../../shared/types'
import { api } from './api'
import { Editor } from './Editor'
import type { FaseVista } from './Estudio'
import type { Pasos } from './Etapas'
import { useEventos } from './eventos'
import { useStored } from './HiloNuevo'
import { Icono } from './Iconos'
import { partirOpciones } from './items'
import { markdown } from './markdown'
import { usePortadas } from './Mesa'
import type { PropsDeVideo } from './Monitor'
import { PanelNavegador } from './Navegador'
import { rutaRedes } from './redes-ruta'
import './EstudioMesa.css'

/**
 * La pantalla de un video con mesa: el video siempre a la izquierda y, a la derecha, lo que toca en su paso (el guion, la
 * voz, las escenas, la entrega) con su botón para seguir. La conversación con el agente es la otra pestaña, y el campo para
 * pedir un cambio queda abajo en las dos. Todo lo demás es del estudio de siempre (`Estudio.tsx`): las fases, el monitor, la
 * línea de tiempo y lo que dejó cada etapa.
 */
export function EstudioMesa({ session, card, cabeza, lineas, campo, fases, vista, delAgente, p, avance, error, trabaja, navegador, paso, video, onFase }: {
  session: SessionMeta
  card: Card
  /** La cabecera del hilo, con los pasos dentro. */
  cabeza(pasos: ReactNode, detalles?: ReactNode): ReactNode
  /** La conversación y el campo del hilo. */
  lineas: ReactNode
  campo: ReactNode
  fases: FaseVista[]
  vista: Fase
  delAgente?: Fase
  p: Pasos
  avance: Avance | null
  error: string
  trabaja: boolean
  navegador: boolean
  /** Lo que dejó o espera la fase que se ve. */
  paso: ReactNode
  video?: PropsDeVideo
  onFase(f: Fase): void
}) {
  const { deCard } = usePortadas([card], null)
  const [elegido, setElegido] = useState<'paso' | 'conversacion' | null>(null)
  const [conLinea, setConLinea] = useStored('lineaDeTiempo', false)
  const [escenas, setEscenas] = useState<HTMLDivElement | null>(null)
  const panel = useRef<HTMLElement>(null)
  // Un paso que aún no tiene nada que enseñar abre en la conversación.
  const fase = fases.find((f) => f.id === vista)
  const terminado = !!avance?.finales?.length
  const conAlgo = vista === 'video' || (vista === 'entrega' && terminado) || !!fase?.etapas.some((i) => p.etapas[i].archivos.length || p.writing[i] !== undefined || p.recibido[i] || p.espera(i))
  const ver = elegido ?? (conAlgo ? 'paso' : 'conversacion')
  const escribir = () => panel.current?.querySelector<HTMLElement>('.field')?.focus()
  const espera = p.current >= 0 && p.espera(p.current)
  const mandar = (text: string) => api(`/api/sessions/${session.id}/send`, { text })
  const pestana = (id: 'paso' | 'conversacion', texto: string) => (
    <button role="tab" className="chip-mesa" aria-selected={ver === id} onClick={() => setElegido(id)}>{texto}</button>
  )
  const portada = deCard(card)

  return (
    <div className="session estudio estudio-mesa" data-ver={ver} style={{ '--portada': portada ? `url("${portada}")` : 'none' } as React.CSSProperties}>
      {cabeza(<Pasos fases={fases} p={p} vista={navegador ? null : vista} delAgente={delAgente} error={error} onElegir={(f) => (setElegido('paso'), onFase(f))} />)}
      {navegador && <PanelNavegador hilo={session.id} trabajando={trabaja} />}
      <div className="estudio-lados" hidden={navegador}>
        {!video ? <div className="estudio-centro estudio-cargando muted">{error ? '' : 'Leyendo el avance…'}</div> : <Editor {...video} visible={!navegador} listaEn={vista === 'video' && ver === 'paso' ? escenas : null} sinLinea={vista !== 'video' || !conLinea} />}
        <section className="estudio-panel" ref={panel}>
          <div className="estudio-pestanas">
            <div className="chips" role="tablist" aria-label="Qué ver">
              {pestana('paso', fase?.nombre ?? 'Este paso')}
              {pestana('conversacion', 'Conversación')}
            </div>
            {vista === 'video' && <button className="estudio-linea-boton" aria-pressed={conLinea} onClick={() => setConLinea(!conLinea)}><Icono de="tramo" /> {conLinea ? 'Ocultar tiempos' : 'Ver tiempos'}</button>}
          </div>
          {ver === 'conversacion' ? <div className="estudio-conversacion">{lineas}</div> : (
            <div className="estudio-paso">
              {vista === 'video' && <div ref={setEscenas} />}
              {paso}
              {terminado && !trabaja && (
                <div className="estudio-botones">
                  <a className="boton fuerte" href={`${rutaRedes('publicaciones')}/${session.id}`}><Icono de="subir" /> Publicar este video</a>
                  <button className="boton" onClick={escribir}>Pedir un cambio</button>
                </div>
              )}
              <Ultimo session={session} trabaja={trabaja} puedeSeguir={!terminado && !espera && !!avance} onMandar={mandar} onConversacion={() => setElegido('conversacion')} onEscribir={escribir} />
            </div>
          )}
          {campo}
        </section>
      </div>
    </div>
  )
}

/** Los cinco pasos, en la cabecera: hechos con su palomita, el que se ve en oscuro y el del agente con su punto. */
function Pasos({ fases, p, vista, delAgente, error, onElegir }: { fases: FaseVista[]; p: Pasos; vista: Fase | null; delAgente?: Fase; error: string; onElegir(f: Fase): void }) {
  return (
    <nav className="pasos-video" aria-label="Pasos del video">
      {fases.map((f) => (
        <button
          key={f.id}
          className={`paso-video ${f.estado.replace(' ', '-')}`}
          disabled={!f.abierta}
          aria-current={f.id === vista ? 'step' : undefined}
          title={f.etapas.map((i) => `${p.etapas[i].nombre}: ${p.state(i)}`).join('\n') || undefined}
          onClick={() => onElegir(f.id)}
        >
          {f.estado === 'hecha' ? <Icono de="palomita" /> : f.id === delAgente && <i className={p.working ? 'dot running' : 'paso-punto'} />}
          {f.nombre}
        </button>
      ))}
      {error && <span className="bad small estudio-error" title={error}>{error}</span>}
    </nav>
  )
}

/**
 * Lo último que dijo el agente, junto a lo que dejó, para contestarle sin abrir la conversación: con sus respuestas si
 * preguntó algo, o con «Me gusta, sigue» si solo espera un visto bueno. Va aparte porque cambia con cada trozo que escribe.
 */
function Ultimo({ session, trabaja, puedeSeguir, onMandar, onConversacion, onEscribir }: { session: SessionMeta; trabaja: boolean; puedeSeguir: boolean; onMandar(texto: string): Promise<unknown>; onConversacion(): void; onEscribir(): void }) {
  const eventos = useEventos(session.id)
  const [mandando, setMandando] = useState(false)
  const [error, setError] = useState('')
  const dicho = useMemo(() => {
    let id = ''
    let texto = ''
    for (let i = (eventos?.length ?? 0) - 1; i >= 0; i--) {
      const e = eventos![i]
      if (e.t === 'user') break
      if (e.t !== 'text' || e.parent) continue
      if (id && e.id !== id) break
      id = e.id
      texto = e.delta + texto
    }
    return partirOpciones(texto)
  }, [eventos, eventos?.length])
  const html = useMemo(() => markdown(dicho.texto), [dicho])
  async function mandar(texto: string) {
    setMandando(true)
    setError('')
    try {
      await onMandar(texto)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setMandando(false)
    }
  }
  if (session.pendiente) return null
  return (
    <>
      {(dicho.texto || trabaja) && (
        <div className="estudio-dicho">
          <header>
            <strong>{trabaja ? <><i className="dot running" /> Trabajando en tu video</> : 'Lo último que te dije'}</strong>
            <button className="link" onClick={onConversacion}>Ver la conversación</button>
          </header>
          {dicho.texto && <div className="md" dangerouslySetInnerHTML={{ __html: html }} />}
        </div>
      )}
      {!trabaja && (dicho.opciones.length > 0 || puedeSeguir) && (
        <div className="estudio-botones">
          {dicho.opciones.length ? dicho.opciones.map((o, i) => <button key={o} className={i ? 'boton' : 'boton fuerte'} disabled={mandando} onClick={() => void mandar(o)}>{o}</button>) : (
            <button className="boton fuerte" disabled={mandando} title="Le dice al agente que así está bien y que siga" onClick={() => void mandar('Me gusta, sigue con el siguiente paso.')}><Icono de="palomita" /> Me gusta, sigue</button>
          )}
          <button className="boton" onClick={onEscribir}>Pedir un cambio</button>
        </div>
      )}
      {error && <p className="bad small">{error}</p>}
    </>
  )
}
