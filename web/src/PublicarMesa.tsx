import { useEffect, useMemo, useRef, useState } from 'react'
import type { Card, SessionMeta, VideoHecho } from '../../shared/types'
import { useCanales } from './Canales'
import { Desplegable } from './Desplegable'
import { Icono } from './Iconos'
import { Portada, usePortadas } from './Mesa'
import { cuando, portadaDe, useVideosDeTodos } from './MisVideos'
import { Publicar } from './Publicar'
import { CalendarioRedes, type EstadoRedes, estadoEnRedes, ResumenRedes } from './Redes'
import { hiloDePublicar, rutaRedes } from './redes-ruta'
import { Ritmos } from './Ritmos'
import { CalendarioYoutube } from './YoutubeCalendario'
import { YoutubeLote } from './YoutubeProgramar'
import './PublicarMesa.css'

/**
 * «Publicar» y su calendario con mesa. Publicar va en tres columnas: los videos por subir, el elegido y sus textos para
 * copiar (los de `Publicar.tsx`); con cuentas conectadas, arriba se programan solos. El calendario pone cada video en su día.
 */
export function PublicarMesa({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { todos, error, otraVuelta } = useVideosDeTodos(cards, sessions)
  const [hechos, setHechos] = useState(false)
  const [estado, setEstado] = useState<EstadoRedes | null>(null)
  const [canal, setCanal] = useState('')
  // Con su hilo: al preparar la carpeta, el archivo puede cambiar de sitio.
  const [elegido, elegir] = useState<{ ruta: string; hilo?: string }>()
  const setElegido = (v?: VideoHecho) => elegir(v && { ruta: v.ruta, hilo: v.sessionId })
  const [hasta, setHasta] = useState(40)
  const canales = useCanales()?.canales ?? []
  const canalDeHilo = useMemo(() => new Map(sessions.map((s) => [s.id, s.canal])), [sessions])
  const canalDe = (v: VideoHecho) => canales.find((c) => c.id === (v.sessionId && canalDeHilo.get(v.sessionId)))
  const programado = (v: VideoHecho) => !!todos?.aMano?.includes(v.ruta) || !!todos?.redes?.programados?.includes(v.ruta)
  const deCanal = (todos?.videos ?? []).filter((v) => !canal || canalDe(v)?.id === canal)
  const listos = deCanal.filter((v) => !programado(v))
  const ya = deCanal.filter(programado)
  const enEstado = estado && todos?.redes ? deCanal.filter((v) => estadoEnRedes(todos.redes!, v.ruta) === estado) : []
  const lista = enEstado.length ? enEstado : hechos ? ya : listos

  // El video con el que se llega desde su pantalla. Si ya está programado, se abre en los programados.
  const pedido = useRef(hiloDePublicar())
  useEffect(() => {
    const v = pedido.current && todos?.videos.find((x) => x.sessionId === pedido.current)
    if (!v) return
    pedido.current = undefined
    setElegido(v)
    setHechos(programado(v))
  }, [todos])
  // Al marcarlo se va a la otra lista, pero sigue abierto: así se puede deshacer.
  const video = todos?.videos.find((v) => v.ruta === elegido?.ruta) ?? todos?.videos.find((v) => v.sessionId && v.sessionId === elegido?.hilo) ?? lista[0]
  useEffect(() => {
    if (!elegido && !pedido.current && lista[0]) setElegido(lista[0])
  })
  const horizontales = listos.filter((v) => v.vertical === false)
  const chip = (nombre: string, n: number, on: boolean, al: () => void) => <button className="chip-mesa" aria-pressed={on} onClick={() => (al(), setEstado(null), setElegido(undefined), setHasta(40))}>{nombre} <b>{n}</b></button>
  if (!todos) return <p className="pub-vacio muted">{error || 'Buscando tus videos…'}</p>
  return (
    <div className="pub">
      <div className="pub-filtros">
        <div className="chips">
          {chip('Por subir', listos.length, !hechos && !enEstado.length, () => setHechos(false))}
          {chip('Programados', ya.length, hechos && !enEstado.length, () => setHechos(true))}
        </div>
        {canales.length > 0 && <Desplegable campo nombre="Canal" valor={canal} opciones={[{ value: '', label: 'Todos los canales' }, ...canales.map((c) => ({ value: c.id, label: c.nombre || 'Sin nombre' }))]} onCambio={(id) => (setCanal(id), setElegido(undefined))} />}
        <ResumenRedes marcas={todos.redes} videos={deCanal} estado={enEstado.length ? estado : null} onEstado={(e) => (setEstado(e), setElegido(undefined))} onCambio={otraVuelta} />
        {horizontales.length > 0 && <YoutubeLote videos={horizontales} />}
      </div>
      {error && <p className="bad small">{error}</p>}
      {!lista.length && !video ? (
        <div className="pub-vacio"><Icono de={hechos ? 'calendario' : 'palomita'} /><strong>{hechos ? 'Aún no programas ninguno' : 'No tienes videos por subir'}</strong><a className="boton fuerte" href="#/new"><Icono de="mas" /> Nuevo video</a></div>
      ) : (
        <div className="pub-cuerpo">
          <div className="pub-lista" role="listbox" aria-label="Videos">
            {lista.slice(0, hasta).map((v) => {
              const c = canalDe(v)
              return (
                <button key={v.ruta} role="option" aria-selected={v.ruta === video?.ruta} className="pub-fila" onClick={() => setElegido(v)}>
                  <Portada src={portadaDe(v)} />
                  <span><strong>{v.titulo}</strong><small>{c ? c.nombre : cards.find((x) => x.id === v.cardId)?.title} · {cuando(v.t)}</small></span>
                </button>
              )
            })}
            {lista.length > hasta && <button className="boton" onClick={() => setHasta(hasta + 40)}>Ver más ({lista.length - hasta})</button>}
          </div>
          {video && <Publicar key={video.ruta} video={video} enPagina onClose={() => {}} />}
        </div>
      )}
    </div>
  )
}

const DIA = 86400_000
/** El lunes de la semana de una fecha, a las 0:00. */
function lunes(t: number) {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}
const clave = (d: Date | number) => new Date(d).toLocaleDateString('sv')
const NOMBRES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

/** La semana por días: cada video en el que sale; el que no tiene fecha, en el que se terminó. */
export function CalendarioMesa({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { todos } = useVideosDeTodos(cards, sessions)
  const { deCard } = usePortadas(cards, todos)
  const [semana, setSemana] = useState(0)
  const inicio = lunes(Date.now())
  inicio.setDate(inicio.getDate() + semana * 7)
  // A mediodía: el cambio de horario no mueve ningún día.
  const dias = NOMBRES.map((nombre, i) => ({ nombre, d: new Date(inicio.getTime() + i * DIA + DIA / 2) }))
  const hoy = clave(Date.now())
  const porDia = new Map<string, { v: VideoHecho; estado: string; clase: string; hora?: string }[]>()
  for (const v of todos?.videos ?? []) {
    const p = todos?.redes?.publicaciones[v.ruta]?.filter((x) => x.cuando && x.estado !== 'descartado').sort((a, b) => a.cuando!.localeCompare(b.cuando!))[0]
    const aMano = todos?.aMano?.includes(v.ruta)
    const dia = p ? p.cuando!.slice(0, 10) : clave(v.t)
    const uno = p ? { v, hora: p.cuando!.slice(11, 16), estado: p.estado === 'publicado' ? 'Publicado' : p.estado === 'error' ? 'Falló' : 'Programado', clase: p.estado === 'error' ? 'mal' : 'hecho' }
      : { v, estado: aMano ? 'Programado a mano' : 'Listo para subir', clase: aMano ? 'hecho' : 'falta' }
    porDia.set(dia, [...(porDia.get(dia) ?? []), uno])
  }
  const mes = (d: Date) => d.toLocaleDateString('es', { day: 'numeric', month: 'long' })
  return (
    <div className="cal">
      <div className="cal-semana">
        <button className="boton" aria-label="Semana anterior" onClick={() => setSemana(semana - 1)}><Icono de="izquierda" /></button>
        <strong>Del {mes(dias[0].d)} al {mes(dias[6].d)}</strong>
        <button className="boton siguiente" aria-label="Semana siguiente" onClick={() => setSemana(semana + 1)}><Icono de="izquierda" /></button>
        {semana !== 0 && <button className="boton" onClick={() => setSemana(0)}>Esta semana</button>}
        <span>Cada video va en el día que sale; si no tiene fecha, en el que se terminó.</span>
      </div>
      <div className="cal-dias">
        {dias.map(({ nombre, d }) => {
          const videos = porDia.get(clave(d)) ?? []
          const esHoy = clave(d) === hoy
          return (
            <section key={nombre} className={`cal-dia${esHoy ? ' hoy' : ''}`}>
              <h2><span>{esHoy ? `Hoy, ${nombre.toLowerCase()}` : nombre}</span><b>{d.getDate()}</b></h2>
              {videos.map(({ v, estado, clase, hora }) => (
                <a key={v.ruta} className="cal-video" href={v.sessionId ? `${rutaRedes('publicaciones')}/${v.sessionId}` : rutaRedes('publicaciones')} title={v.titulo}>
                  <Portada src={portadaDe(v) ?? deCard(cards.find((c) => c.id === v.cardId))} />
                  <strong>{v.titulo}</strong>
                  <small className={clase}>{hora && `${hora} · `}{estado}</small>
                </a>
              ))}
              {!videos.length && <div className="cal-nada">{esHoy ? <a className="boton fuerte" href="#/new">Hacer uno</a> : 'Sin video'}</div>}
            </section>
          )
        })}
      </div>
      <div className="cal-ritmo">
        <h2>Cuántos salen y a qué hora</h2>
        <CalendarioRedes marcas={todos?.redes} />
        <CalendarioYoutube />
        <Ritmos />
      </div>
    </div>
  )
}
