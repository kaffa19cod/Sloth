import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { partesDePublicar, type PublicarVideo } from '../../shared/canales'
import type { VideoHecho } from '../../shared/types'
import { api } from './api'
import { Icono } from './Iconos'
import { abrirRuta } from './web'
import './Publicar.css'

/**
 * «Publicar», desde «Mis videos», para quien sube sus videos a mano: abre la carpeta de entrega del video en el
 * Explorador (el MP4 ya señalado, su miniatura y `publicar.md`), enseña `publicar.md` por red con un «Copiar» en cada
 * texto, deja cambiarlo y marca el video como programado a mano, para filtrar en «Mis videos» los que faltan
 * (`server/publicar.ts`). Un video sin entrega (de antes, o de una carpeta de fuera) se prepara aquí.
 */
export function Publicar({ video, onClose, enPagina }: { video: VideoHecho; onClose(): void; /** mesa: en su página (`PublicarMesa.tsx`), sin diálogo: el video a un lado y los textos al otro. */ enPagina?: boolean }) {
  const [estado, setEstado] = useState<PublicarVideo | null>(null)
  const [error, setError] = useState('')
  const [preparando, setPreparando] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [copiado, setCopiado] = useState('')
  const [viendo, setViendo] = useState(false)
  const q = `ruta=${encodeURIComponent(video.ruta)}`

  useEffect(() => {
    let vivo = true
    api<PublicarVideo>(`/api/publicar?${q}`).then((e) => vivo && setEstado(e), (e) => vivo && setError(e.message))
    return () => void (vivo = false)
  }, [q])

  useEffect(() => {
    if (enPagina) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && !preparando && editando === null && onClose()
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })

  async function hacer(pedido: Promise<PublicarVideo>, avisar = false) {
    setError('')
    try {
      setEstado(await pedido)
      // «Mis videos» vuelve a pedir la lista: cambió la marca, o la entrega movió el video de nombre.
      if (avisar) dispatchEvent(new Event('lafabrica-videos'))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  async function preparar() {
    setPreparando(true)
    await hacer(api<PublicarVideo>('/api/publicar/preparar', { ruta: video.ruta }), true)
    setPreparando(false)
  }
  function copiar(clave: string, texto: string) {
    void navigator.clipboard.writeText(texto).then(
      () => (setCopiado(clave), setTimeout(() => setCopiado((c) => (c === clave ? '' : c)), 1500)),
      () => setError('No se pudo copiar: el navegador no dio permiso.')
    )
  }
  const botonCopiar = (clave: string, texto: string) => (
    <button className="publicar-copiar" onClick={() => copiar(clave, texto)} title="Copiar">
      <Icono de={copiado === clave ? 'palomita' : 'copiar'} /> {copiado === clave ? 'Copiado' : 'Copiar'}
    </button>
  )

  const partes = estado?.md ? partesDePublicar(estado.md) : null
  const fecha = estado?.aMano ? new Date(estado.aMano).toLocaleDateString('es', { day: 'numeric', month: 'short' }) : ''

  const sinEntrega = (
    <div className="publicar-vacio">
      <p>Este video aún no tiene su carpeta para publicar. La Fábrica la arma con el video, su miniatura y los textos para cada red, que escribe tu agente con su guion.</p>
      <button className="primary" disabled={preparando} onClick={() => void preparar()}>
        {preparando ? 'Preparando… (puede tardar un minuto)' : 'Preparar para publicar'}
      </button>
    </div>
  )
  const textos = editando !== null ? (
      <div className="publicar-editar">
        <textarea value={editando} onChange={(e) => setEditando(e.target.value)} rows={16} spellCheck autoFocus />
        <div className="modal-actions">
          <button className="ghost" onClick={() => setEditando(null)}>
            Cancelar
          </button>
          <button className="primary" onClick={() => void hacer(api<PublicarVideo>('/api/publicar/md', { ruta: video.ruta, md: editando })).then(() => setEditando(null))}>
            Guardar
          </button>
        </div>
      </div>
    ) : partes ? (
      <div className="publicar-textos">
        {partes.titulo && (
          <div className="publicar-campo">
            <span className="publicar-etiqueta">Título del video</span>
            <p>{partes.titulo}</p>
            {botonCopiar('titulo', partes.titulo)}
          </div>
        )}
        {partes.redes.map((r) => (
          <section key={r.red} className="publicar-red">
            <h3>{r.red}</h3>
            {r.campos.map((c, i) => (
              <div key={i} className="publicar-campo">
                <span className="publicar-etiqueta">{c.nombre}</span>
                <p>{c.texto}</p>
                {botonCopiar(`${r.red}-${i}`, c.texto)}
              </div>
            ))}
          </section>
        ))}
        <button className="link publicar-cambiar" onClick={() => setEditando(estado?.md ?? '')}>
          <Icono de="lapiz" /> Cambiar los textos
        </button>
      </div>
    ) : (
      <div className="publicar-vacio">
        <p>Falta publicar.md: los títulos, la descripción y los tags de cada red.</p>
        <button className="primary" disabled={preparando} onClick={() => void preparar()}>
          {preparando ? 'Escribiendo… (puede tardar un minuto)' : 'Escribir publicar.md'}
        </button>
      </div>
    )
  const pie = estado && (
      <footer className="publicar-pie">
        {estado.aMano ? (
          <>
            <span className="insignia hecho">Programado a mano el {fecha}</span>
            <button className="link" onClick={() => void hacer(api<PublicarVideo>('/api/publicar/a-mano', { ruta: video.ruta, si: false }), true)}>
              Deshacer
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => void hacer(api<PublicarVideo>('/api/publicar/a-mano', { ruta: video.ruta, si: true }), true)}>
            <Icono de="palomita" /> Ya lo programé a mano
          </button>
        )}
      </footer>
    )
  if (enPagina) {
    return (
      <>
        <section className="pub-video">
          <div className={`pub-marco${video.vertical === false ? ' horizontal' : ''}`}>
            {viendo ? <video src={video.src} controls autoPlay /> : <img src={estado?.miniatura ? `/api/publicar/miniatura?${q}` : `${video.src}&cuadro`} alt="" />}
          </div>
          <div className="pub-video-botones">
            <button className="boton" onClick={() => setViendo(!viendo)}><Icono de={viendo ? 'imagen' : 'video'} /> {viendo ? 'Portada' : 'Ver'}</button>
            <button className="boton" onClick={() => void abrirRuta(estado?.video ?? estado?.entrega ?? video.ruta).catch((e) => setError(e.message))}><Icono de="carpeta" /> Carpeta</button>
          </div>
        </section>
        <section className="pub-textos" aria-label="Los textos de cada red">
          <h2>{video.titulo}</h2>
          {!estado ? !error && <p className="muted">Cargando…</p> : !estado.entrega ? sinEntrega : textos}
          {error && <p className="bad small">{error}</p>}
          {pie}
        </section>
      </>
    )
  }

  return createPortal(
    <div className="modal-backdrop" onClick={() => !preparando && editando === null && onClose()}>
      <div className="modal publicar" role="dialog" aria-modal aria-label={`Publicar «${video.titulo}»`} onClick={(e) => e.stopPropagation()}>
        <header className="publicar-cabeza">
          <h2>Publicar</h2>
          <span className="publicar-nombre" title={video.titulo}>
            {video.titulo}
          </span>
          <button className="ghost publicar-cerrar" aria-label="Cerrar" onClick={onClose} disabled={preparando}>
            <Icono de="cerrar" />
          </button>
        </header>

        {!estado ? (
          !error && <p className="muted">Cargando…</p>
        ) : !estado.entrega ? (
          sinEntrega
        ) : (
          <>
            <div className="publicar-archivos">
              <img
                className={video.vertical === false ? 'horizontal' : ''}
                src={estado.miniatura ? `/api/publicar/miniatura?${q}` : `${video.src}&cuadro`}
                alt="Miniatura"
              />
              <div className="publicar-archivos-texto">
                <strong>{estado.video?.split(/[\\/]/).pop() ?? 'Sin video en la carpeta'}</strong>
                <span className="muted small">{estado.miniatura ? 'Con su miniatura y publicar.md, en la misma carpeta.' : 'Sin miniatura en la carpeta.'}</span>
                <code className="publicar-ruta" title={estado.entrega}>
                  {estado.entrega}
                </code>
                <button className="primary" onClick={() => void abrirRuta(estado.video ?? estado.entrega!).catch((e) => setError(e.message))}>
                  <Icono de="carpeta" /> Abrir carpeta
                </button>
              </div>
            </div>

            {textos}
          </>
        )}

        {error && <p className="bad small">{error}</p>}

        {pie}
      </div>
    </div>,
    document.body
  )
}
