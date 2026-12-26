import { useEffect, useRef, useState } from 'react'
import type { Card, SessionMeta, VideoHecho, VideosDeTodos } from '../../shared/types'
import { api } from './api'
import { EtiquetaCanal, SIN_CANAL, TarjetasCanal, TiraEstilos, useCanalesDeVideos } from './CanalesMesa'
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
 * «Publicar» y su calendario con mesa. Publicar son dos pantallas: todos los videos terminados, por canal, estilo y si ya
 * se programaron; y al abrir uno, él con sus textos para copiar (los de `Publicar.tsx`) y el paso al siguiente. Con
 * cuentas conectadas, arriba se programan solos. El calendario es una línea por canal: se ve cuál se queda sin videos.
 */

/** Cuándo y cómo sale un video: programado en tus redes, a mano, o aún por subir. */
function salidaDe(todos: VideosDeTodos | null, v: VideoHecho) {
  const p = todos?.redes?.publicaciones[v.ruta]?.filter((x) => x.cuando && x.estado !== 'descartado').sort((a, b) => a.cuando!.localeCompare(b.cuando!))[0]
  if (p) return { dia: p.cuando!.slice(0, 10), hora: p.cuando!.slice(11, 16), estado: p.estado === 'publicado' ? 'Publicado' : p.estado === 'error' ? 'Falló' : 'Programado', clase: p.estado === 'error' ? 'mal' : 'hecho' }
  const hecho = !!todos?.aMano?.includes(v.ruta) || !!todos?.redes?.programados?.includes(v.ruta)
  return { dia: clave(v.t), hora: '', estado: hecho ? 'Programado' : 'Por subir', clase: hecho ? 'hecho' : 'falta' }
}

/** El video que se abre al llegar desde el calendario: su hilo no basta, porque puede tener varios. */
let pedido: string | undefined
const TANDA = 48

export function PublicarMesa({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { todos, error, otraVuelta } = useVideosDeTodos(cards, sessions)
  const de = useCanalesDeVideos(sessions)
  const [ver, setVer] = useState<'falta' | 'hecho' | 'todos'>('falta')
  const [estado, setEstado] = useState<EstadoRedes | null>(null)
  const [estilo, setEstilo] = useState<string>()
  const [busca, setBusca] = useState('')
  const [hasta, setHasta] = useState(TANDA)
  const [fallo, setFallo] = useState('')
  // El abierto, con su hilo (al preparar la carpeta, el archivo puede cambiar de sitio) y los que se veían al abrirlo: al
  // marcarlo sale de la lista, y «Siguiente» sigue por donde iba.
  const [abierto, setAbierto] = useState<{ ruta: string; hilo?: string; lista: string[] }>()
  const raiz = useRef<HTMLDivElement>(null)
  const arriba = useRef(0)

  const videos = todos?.videos ?? []
  const hecho = (v: VideoHecho) => !!todos?.aMano?.includes(v.ruta) || !!todos?.redes?.programados?.includes(v.ruta)
  const delCanal = (canal: string) => videos.filter((v) => (!canal || de.deHilo(v.sessionId) === canal) && (!estilo || v.cardId === estilo))
  const porEstilo = new Map<string, number>()
  for (const v of videos) if (!de.valor || de.deHilo(v.sessionId) === de.valor) porEstilo.set(v.cardId, (porEstilo.get(v.cardId) ?? 0) + 1)
  const plano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const suyos = delCanal(de.valor).filter((v) => plano(`${v.titulo} ${v.archivo}`).includes(plano(busca.trim())))
  const faltan = suyos.filter((v) => !hecho(v))
  const enEstado = estado && todos?.redes ? suyos.filter((v) => estadoEnRedes(todos.redes!, v.ruta) === estado) : []
  const lista = enEstado.length ? enEstado : ver === 'todos' ? suyos : ver === 'falta' ? faltan : suyos.filter(hecho)

  const abrir = (v: VideoHecho, rutas = lista.map((x) => x.ruta)) => {
    if (!abierto) {
      arriba.current = raiz.current?.scrollTop ?? 0
      // Una entrada en el historial: «atrás» vuelve a la cuadrícula.
      history.pushState({ publicar: true }, '')
    }
    setAbierto({ ruta: v.ruta, hilo: v.sessionId, lista: rutas })
  }
  const volver = () => (history.state?.publicar ? history.back() : setAbierto(undefined))
  useEffect(() => {
    const atras = () => setAbierto(undefined)
    addEventListener('popstate', atras)
    return () => removeEventListener('popstate', atras)
  }, [])
  // De vuelta en la cuadrícula, donde estaba.
  useEffect(() => { if (!abierto) raiz.current?.scrollTo(0, arriba.current) }, [abierto])
  // El video con el que se llega desde su pantalla o desde el calendario.
  const llega = useRef(hiloDePublicar())
  useEffect(() => {
    if (!todos || !llega.current) return
    const v = todos.videos.find((x) => x.ruta === pedido) ?? todos.videos.find((x) => x.sessionId === llega.current)
    llega.current = pedido = undefined
    if (v) setAbierto({ ruta: v.ruta, hilo: v.sessionId, lista: faltan.map((x) => x.ruta) })
  }, [todos])

  if (!todos) return <p className="pub-vacio muted">{error || 'Buscando tus videos…'}</p>
  const video = abierto && (videos.find((v) => v.ruta === abierto.ruta) ?? videos.find((v) => v.sessionId && v.sessionId === abierto.hilo))
  if (abierto && video) {
    const i = abierto.lista.indexOf(abierto.ruta)
    const quedan = abierto.lista.map((r) => videos.find((v) => v.ruta === r)).filter((v) => !!v)
    const paso = (n: number) => videos.find((v) => v.ruta === abierto.lista[i + n])
    const boton = (n: number, texto: string) => <button className={`boton${n > 0 && hecho(video) ? ' fuerte' : ''}`} disabled={i < 0 || !paso(n)} onClick={() => abrir(paso(n)!, abierto.lista)}>{texto}</button>
    return (
      <div key="uno" className="pub pub-uno">
        <div className="pub-barra">
          <button className="boton" onClick={volver}><Icono de="izquierda" /> Todos los videos</button>
          <EtiquetaCanal de={de} hilo={video.sessionId} />
          <span className="pub-de">{cards.find((c) => c.id === video.cardId)?.title} · {cuando(video.t)}</span>
          {i >= 0 && quedan.length > 1 && <span className="pub-pasos">{boton(-1, 'Anterior')}<span>{i + 1} de {abierto.lista.length}</span>{boton(1, 'Siguiente')}</span>}
        </div>
        <div className="pub-cuerpo"><Publicar key={video.ruta} video={video} enPagina onClose={() => {}} /></div>
      </div>
    )
  }

  async function marcar(v: VideoHecho, si: boolean) {
    setFallo('')
    try {
      await api('/api/publicar/a-mano', { ruta: v.ruta, si })
      dispatchEvent(new Event('lafabrica-videos'))
    } catch (e) {
      setFallo(`No se pudo marcar «${v.titulo}»: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const horizontales = faltan.filter((v) => v.vertical === false)
  const chip = (id: typeof ver, nombre: string, n: number) => <button className="chip-mesa" aria-pressed={ver === id && !enEstado.length} onClick={() => (setVer(id), setEstado(null), setHasta(TANDA))}>{nombre} <b>{n}</b></button>
  return (
    <div key="todos" className="pub pub-todos" ref={raiz}>
      <TarjetasCanal de={{ ...de, elegir: (id) => (de.elegir(id), setHasta(TANDA)) }} cuenta={(id) => {
        const l = delCanal(id)
        const n = l.filter((v) => !hecho(v)).length
        return { hay: l.length > 0, fuerte: n ? `${n} por subir` : l.length ? 'Al día' : 'Sin videos', resto: l.length > n ? `${l.length - n} ya programado${l.length - n === 1 ? '' : 's'}` : '' }
      }} />
      <TiraEstilos cards={cards} cuantos={porEstilo} valor={estilo} onCambio={(id) => (setEstilo(id), setHasta(TANDA))} />
      <div className="pub-filtros">
        <div className="chips">{chip('falta', 'Por subir', faltan.length)}{chip('hecho', 'Programados', suyos.length - faltan.length)}{chip('todos', 'Todos', suyos.length)}</div>
        <label className="mis-buscar"><Icono de="buscar" /><input type="search" aria-label="Buscar un video" placeholder="Buscar un video" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        <ResumenRedes marcas={todos.redes} videos={suyos} estado={enEstado.length ? estado : null} onEstado={setEstado} onCambio={otraVuelta} />
        {horizontales.length > 0 && <YoutubeLote videos={horizontales} />}
      </div>
      {(error || fallo) && <p className="bad small" role="alert">{fallo || error}</p>}
      {lista.length ? (
        <ul className="pub-rejilla">
          {lista.slice(0, hasta).map((v) => {
            const s = salidaDe(todos, v)
            return (
              <li key={v.ruta} data-ancho={v.vertical === false || undefined}>
                <button className="pub-carta" onClick={() => abrir(v)} title={v.titulo}>
                  <span className="pub-portada"><Portada src={portadaDe(v)} /><i className={s.clase}>{s.estado}{s.hora && ` ${fechaCorta(s.dia)}, ${s.hora}`}</i></span>
                  <strong>{v.titulo}</strong>
                  {!de.valor && <EtiquetaCanal de={de} hilo={v.sessionId} />}
                  <small>{cards.find((c) => c.id === v.cardId)?.title} · {cuando(v.t)}</small>
                </button>
                {!s.hora && <button className="pub-marcar" onClick={() => void marcar(v, !hecho(v))}>{hecho(v) ? 'Quitar marca' : <><Icono de="palomita" /> Ya lo programé</>}</button>}
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="pub-vacio"><Icono de={ver === 'hecho' ? 'calendario' : 'palomita'} /><strong>{busca ? 'Ningún video se llama así' : ver === 'hecho' ? 'Aún no programas ninguno' : ver === 'falta' && suyos.length ? 'Todo está programado' : 'No hay videos aquí'}</strong></div>
      )}
      {lista.length > hasta && <button className="boton pub-mas" onClick={() => setHasta(hasta + TANDA)}>Ver más ({lista.length - hasta})</button>}
    </div>
  )
}

const DIA = 86400_000
const clave = (d: Date | number) => new Date(d).toLocaleDateString('sv')
/** `2026-12-28` → «lun 28 dic». A mediodía: el cambio de horario no mueve ningún día. */
const fechaCorta = (dia: string) => new Date(`${dia}T12:00`).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')
const DIAS = 14

/** Una línea por canal: cada video en el día que sale (o en el que se terminó, si no tiene fecha) y cuánto lleva sin uno. */
export function CalendarioMesa({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { todos } = useVideosDeTodos(cards, sessions)
  const { deCard } = usePortadas(cards, todos)
  const de = useCanalesDeVideos(sessions)
  const [paso, setPaso] = useState(0)
  const [mirando, setMirando] = useState<{ canal: string; dia: string }>()
  // Donde no caben los catorce días (el celular) se desplaza: empieza con hoy y mañana a la vista.
  const lineas = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const dia = lineas.current?.querySelector<HTMLElement>('.agenda-dias .hoy')
    if (dia) lineas.current!.scrollLeft = dia.offsetLeft + dia.offsetWidth * 2 - lineas.current!.clientWidth
  }, [paso])
  const hoy = clave(Date.now())
  const medio = new Date(`${hoy}T12:00`).getTime()
  // Hoy va en la décima: detrás, lo hecho; delante, lo que viene.
  const dias = Array.from({ length: DIAS }, (_, i) => clave(medio + (i - 9 + paso * 7) * DIA))
  const videos = (todos?.videos ?? []).map((v) => ({ v, ...salidaDe(todos, v), canal: de.deHilo(v.sessionId) }))
  type Uno = (typeof videos)[number]
  const filas = [...de.canales.map((c) => ({ id: c.id, nombre: c.nombre, tono: c.tono as number | undefined })), { id: SIN_CANAL, nombre: de.canales.length ? 'Sin canal' : 'Tus videos', tono: undefined }]
    .map((f) => ({ ...f, suyos: videos.filter((x) => x.canal === f.id) })).filter((f) => f.id !== SIN_CANAL || f.suyos.length || !de.canales.length)
  const comoVa = (suyos: Uno[]): [string, boolean] => {
    const sigue = suyos.filter((x) => x.hora && x.estado === 'Programado' && x.dia >= hoy).sort((a, b) => (a.dia + a.hora).localeCompare(b.dia + b.hora))[0]
    if (sigue) return [`Sale ${sigue.dia === hoy ? 'hoy' : `el ${fechaCorta(sigue.dia)}`}, ${sigue.hora}`, false]
    const ultimo = suyos.map((x) => x.dia).filter((d) => d <= hoy).sort().at(-1)
    if (!ultimo) return ['Sin videos todavía', true]
    const n = Math.round((medio - new Date(`${ultimo}T12:00`).getTime()) / DIA)
    return [n === 0 ? 'Con video de hoy' : n === 1 ? 'El último, ayer' : `${n} días sin video`, n > 2]
  }
  const abrir = (v: VideoHecho) => {
    pedido = v.ruta
    location.hash = `${rutaRedes('publicaciones')}${v.sessionId ? `/${v.sessionId}` : ''}`
  }
  return (
    <div className="agenda">
      <div className="agenda-cabeza">
        <h2>{fechaCorta(dias[0])} al {fechaCorta(dias[DIAS - 1])}</h2>
        <span className="agenda-leyenda"><i className="falta" /> Por subir <i className="hecho" /> Programado o publicado</span>
        <div>
          {paso !== 0 && <button className="boton" onClick={() => setPaso(0)}>Ir a hoy</button>}
          <button className="boton" onClick={() => setPaso(paso - 1)}>Una semana antes</button>
          <button className="boton" onClick={() => setPaso(paso + 1)}>Una semana después</button>
        </div>
      </div>
      <div className="agenda-lineas" ref={lineas}>
        <div className="agenda-dias" aria-hidden="true"><span />{dias.map((d) => <span key={d} className={d === hoy ? 'hoy' : undefined}>{d === hoy ? 'Hoy' : new Date(`${d}T12:00`).toLocaleDateString('es', { weekday: 'short' })}<b>{Number(d.slice(8))}</b></span>)}</div>
        {filas.map((f) => {
          const [va, poco] = comoVa(f.suyos)
          const faltan = f.suyos.filter((x) => x.clase === 'falta').length
          const vistos = mirando?.canal === f.id ? f.suyos.filter((x) => x.dia === mirando.dia) : []
          return (
            <section key={f.id} className="agenda-linea" data-tono={f.tono} aria-label={f.nombre}>
              <a className="agenda-canal" href={rutaRedes('publicaciones')} onClick={() => de.elegir(de.canales.length ? f.id : '')} title="Ver sus videos en Publicar">
                <span className="agenda-ficha"><strong>{f.nombre}</strong><span className={poco ? 'poco' : undefined}>{va}</span>{faltan > 0 && <small>{faltan} por subir</small>}</span>
              </a>
              {dias.map((d) => {
                const l = f.suyos.filter((x) => x.dia === d)
                const estado = l.some((x) => x.clase === 'mal') ? 'mal' : l.some((x) => x.clase === 'falta') ? 'falta' : 'hecho'
                return (
                  <span key={d} className={`agenda-dia${d === hoy ? ' hoy' : ''}`}>
                    {l.length > 0 && (
                      <button className="agenda-pila" aria-expanded={l.length > 1 ? mirando?.canal === f.id && mirando.dia === d : undefined} title={l.length > 1 ? `${l.length} videos` : `${l[0].v.titulo}\n${l[0].estado}${l[0].hora && `, ${l[0].hora}`}`} aria-label={`${fechaCorta(d)}: ${l.length === 1 ? l[0].v.titulo : `${l.length} videos`}`}
                        onClick={() => (l.length === 1 ? abrir(l[0].v) : setMirando(mirando?.canal === f.id && mirando.dia === d ? undefined : { canal: f.id, dia: d }))}>
                        {l.slice(0, 3).reverse().map((x) => <Portada key={x.v.ruta} src={portadaDe(x.v) ?? deCard(cards.find((c) => c.id === x.v.cardId))} />)}
                        {l.length > 1 && <b>{l.length}</b>}<i className={estado} />
                      </button>
                    )}
                  </span>
                )
              })}
              {vistos.length > 0 && (
                <div className="agenda-abierto">
                  <strong>{fechaCorta(mirando!.dia)}</strong>
                  {vistos.map((x) => <button key={x.v.ruta} onClick={() => abrir(x.v)}><Portada src={portadaDe(x.v)} /><span><strong>{x.v.titulo}</strong><small className={x.clase}>{x.hora && `${x.hora} · `}{x.estado}</small></span></button>)}
                </div>
              )}
            </section>
          )
        })}
      </div>
      <p className="agenda-nota">Cada video va en el día que sale. Si no tiene fecha, en el que se terminó.{!de.canales.length && <> <a href="#/opciones/canales">Crea tus canales</a> y cada uno tendrá su línea.</>}</p>
      <div className="cal-ritmo">
        <h2>Cuántos salen y a qué hora</h2>
        <CalendarioRedes marcas={todos?.redes} />
        <CalendarioYoutube />
        <Ritmos />
      </div>
    </div>
  )
}
