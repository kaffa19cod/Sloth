import { useEffect, useState } from 'react'
import type { CodigoRed, EstadoRed } from '../../shared/web'
import { api } from './api'
import { hace } from './FabricaWeb'
import { Icono } from './Iconos'
import './FabricaWeb.css'

const TIPO = { nombre: 'La de siempre: no cambia', casa: 'Tu red de casa', tailscale: 'Tailscale, también fuera de casa' } as const

/** Opciones → Desde otra computadora (ADR 0035, `server/en-red.ts`): encenderla, conectar una laptop y ver o quitar las que entran. */
export function EnRedOpciones() {
  const [e, setE] = useState<EstadoRed>()
  const [error, setError] = useState('')
  const [codigo, setCodigo] = useState<CodigoRed | null>(null)
  const [copiada, setCopiada] = useState('')
  const pedir = (ruta: string, body?: unknown) => {
    setError('')
    return api<EstadoRed>(ruta, body).then(setE, (x: Error) => setError(x.message))
  }
  useEffect(() => void pedir('/api/en-red'), [])
  // Con el código a la vista, se mira si ya entró; al usarse o vencer, se quita.
  const cuantos = e?.dispositivos.length
  useEffect(() => setCodigo(null), [cuantos])
  useEffect(() => {
    if (!codigo) return
    const t = setInterval(() => (Date.parse(codigo.vence) < Date.now() ? setCodigo(null) : void pedir('/api/en-red')), 2000)
    return () => clearInterval(t)
  }, [codigo])

  if (!e)
    return (
      <div className="fila">
        <span className="muted small">{error || 'Mirando…'}</span>
      </div>
    )
  const este = e.dispositivos.some((d) => d.este)
  const encender = () => {
    if (e.activo && este && !confirm('Estás usando La Fábrica desde esta computadora: al apagarla, se desconecta. ¿Apagarla?')) return
    setCodigo(null)
    void pedir('/api/en-red', { activo: !e.activo })
  }
  const quitar = (id: string, esta?: boolean) => {
    if (esta && !confirm('Es la computadora que estás usando: se desconecta ahora. ¿Quitarla?')) return
    void pedir('/api/en-red/quitar', { id })
  }
  const copiar = (url: string) =>
    void navigator.clipboard.writeText(url).then(
      () => (setCopiada(url), setTimeout(() => setCopiada(''), 1500)),
      () => {}
    )
  return (
    <>
      <div className="item">
        <div className="fila">
          <div className="fila-nombre">
            <strong>Usar esta Fábrica desde tu laptop</strong>
            <span className={e.error ? 'falta' : undefined}>{e.error ?? (e.activo ? 'Encendida: entran solo las computadoras que conectes' : 'Apagada: nadie entra por la red')}</span>
          </div>
          <label className="con-interruptor">
            Encendida
            <button role="switch" aria-checked={e.activo} className={`interruptor${e.activo ? ' on' : ''}`} onClick={encender}>
              <span />
            </button>
          </label>
        </div>
        {error && (
          <div className="fila-extra">
            <p className="bad small">{error}</p>
          </div>
        )}
      </div>
      {e.activo && !e.error && (
        <div className="item">
          <div className="fila">
            <div className="fila-nombre">
              <strong>Conectar una computadora</strong>
              <span>Se hace una vez; después entra sola.</span>
            </div>
            <button className="ghost small" onClick={() => void api<CodigoRed>('/api/en-red/codigo', {}).then(setCodigo, (x: Error) => setError(x.message))}>
              {codigo ? 'Otro código' : 'Conectar'}
            </button>
          </div>
          <div className="fila-extra web-codigo">
            <p className="small">En el navegador de la otra computadora, abre una de estas direcciones:</p>
            <ul className="en-red-direcciones">
              {e.direcciones.map((d) => (
                <li key={d.url}>
                  <span className="mono">{d.url}</span>
                  <span className="muted small">{TIPO[d.tipo]}</span>
                  <button className="ghost small" aria-label={`Copiar ${d.url}`} onClick={() => copiar(d.url)}>
                    <Icono de={copiada === d.url ? 'palomita' : 'copiar'} />
                  </button>
                </li>
              ))}
            </ul>
            {codigo && (
              <>
                <p className="small">Y escribe este código:</p>
                <p className="web-codigo-corto mono">{codigo.codigo}</p>
                <p className="small muted">Vale una sola vez y por 10 minutos. Quien lo use entra a tu Fábrica con todos sus permisos.</p>
              </>
            )}
          </div>
        </div>
      )}
      {e.dispositivos.map((d) => (
        <div className="item" key={d.id}>
          <div className="fila">
            <div className="fila-nombre">
              <strong>
                {d.nombre}
                {d.este && <span className="muted"> · esta</span>}
              </strong>
              <span>
                Entró {hace(d.visto)} · conectada {hace(d.creado)}
              </span>
            </div>
            <button className="ghost small" onClick={() => quitar(d.id, d.este)}>
              Quitar
            </button>
          </div>
        </div>
      ))}
    </>
  )
}
