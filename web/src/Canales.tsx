import { useEffect, useRef, useState } from 'react'
import { MODELOS_ZAIB, REDES_CANAL, type Canal, type CanalesApi, type ModeloZaib, type RedCanal } from '../../shared/canales'
import { api } from './api'
import './Canales.css'
import { Desplegable } from './Desplegable'
import { Icono } from './Iconos'
import { Logo } from './Logos'
import { abrirRuta, enLaWeb } from './web'

/** Lo guardado, compartido por Opciones, el compositor y «Mis videos»: se lee una vez y se avisa al cambiar. */
let ultima: CanalesApi | undefined
const oyentes = new Set<(c: CanalesApi) => void>()
let leyendo: Promise<void> | undefined
function poner(c: CanalesApi) {
  ultima = c
  for (const o of oyentes) o(c)
}

/** Lo que falló al leerlos (un servidor de antes, sin `/api/canales`, hasta «Reiniciar backend»). */
let fallo = ''
const oyentesFallo = new Set<(f: string) => void>()
function leer() {
  leyendo ??= api<CanalesApi>('/api/canales').then(
    (c) => {
      fallo = ''
      for (const o of oyentesFallo) o('')
      poner(c)
    },
    (e) => {
      leyendo = undefined
      fallo = e instanceof Error ? e.message : String(e)
      for (const o of oyentesFallo) o(fallo)
    }
  )
}

/** Tus canales (Opciones → Canales). `undefined` mientras se leen o si no se pudieron leer. */
export function useCanales(): CanalesApi | undefined {
  const [c, setC] = useState(ultima)
  useEffect(() => {
    oyentes.add(setC)
    leer()
    return () => void oyentes.delete(setC)
  }, [])
  return c
}

function useFallo(): string {
  const [f, setF] = useState(fallo)
  useEffect(() => {
    oyentesFallo.add(setF)
    return () => void oyentesFallo.delete(setF)
  }, [])
  return f
}

const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5)

/**
 * Opciones → Canales: cada canal con su nombre, las redes donde publica y su voz de ZaibTTS (el modelo y el id de la
 * voz), y la carpeta donde se entregan los videos. Se guarda solo, un momento después de dejar de escribir.
 */
export function CanalesOpciones() {
  const guardado = useCanales()
  const noSeLeyo = useFallo()
  const [conf, setConf] = useState<CanalesApi>()
  const [estado, setEstado] = useState<'' | 'guardando' | 'guardado' | 'error'>('')
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => setConf((c) => c ?? guardado), [guardado])
  useEffect(() => () => clearTimeout(espera.current), [])

  function cambiar(nueva: CanalesApi) {
    setConf(nueva)
    setEstado('')
    clearTimeout(espera.current)
    espera.current = setTimeout(async () => {
      setEstado('guardando')
      try {
        poner(await api<CanalesApi>('/api/canales', { canales: nueva.canales, carpeta: nueva.carpeta }))
        setEstado('guardado')
      } catch {
        setEstado('error')
      }
    }, 600)
  }

  if (!conf && noSeLeyo)
    return (
      <div className="canal-fila canal-pie">
        <span className="bad small">No se pudieron leer tus canales. Si acabas de actualizar, pulsa «Reiniciar backend» y vuelve a intentarlo.</span>
        <button className="ghost" onClick={leer}>
          <Icono de="recargar" /> Reintentar
        </button>
      </div>
    )
  if (!conf) return <p className="muted small canales-cargando">Leyendo tus canales…</p>
  const canal = (id: string, cambio: Partial<Canal>) => cambiar({ ...conf, canales: conf.canales.map((c) => (c.id === id ? { ...c, ...cambio } : c)) })
  const raiz = conf.carpeta || conf.porDefecto
  return (
    <div className="canales">
      {conf.canales.map((c) => (
        <div className="canal" key={c.id}>
          <div className="canal-fila">
            <input className="canal-nombre" aria-label="Nombre del canal" placeholder="Nombre del canal" value={c.nombre} onChange={(e) => canal(c.id, { nombre: e.target.value })} />
            <button className="ghost small" title="Quitar este canal (sus videos se quedan)" aria-label={`Quitar ${c.nombre || 'el canal'}`} onClick={() => cambiar({ ...conf, canales: conf.canales.filter((x) => x.id !== c.id) })}>
              <Icono de="basura" />
            </button>
          </div>
          <div className="canal-redes" role="group" aria-label="Redes del canal">
            {(Object.keys(REDES_CANAL) as RedCanal[]).map((r) => (
              <label key={r} className={c.redes.includes(r) ? 'on' : ''}>
                <input type="checkbox" checked={c.redes.includes(r)} onChange={(e) => canal(c.id, { redes: e.target.checked ? [...c.redes, r] : c.redes.filter((x) => x !== r) })} />
                <Logo de={r} nombre={REDES_CANAL[r]} chico /> {REDES_CANAL[r]}
              </label>
            ))}
          </div>
          <div className="canal-voz">
            <span className="small muted">Voz de ZaibTTS</span>
            <Desplegable
              nombre="Modelo de voz"
              valor={c.voz?.modelo ?? 'minimax'}
              opciones={(Object.keys(MODELOS_ZAIB) as ModeloZaib[]).map((m) => ({ value: m, label: MODELOS_ZAIB[m] }))}
              onCambio={(m) => canal(c.id, { voz: { id: c.voz?.id ?? '', modelo: m as ModeloZaib } })}
            />
            <input className="mono" aria-label="Id de la voz" placeholder="Id de la voz (voice_id)" value={c.voz?.id ?? ''} onChange={(e) => canal(c.id, { voz: { modelo: c.voz?.modelo ?? 'minimax', id: e.target.value } })} />
          </div>
        </div>
      ))}
      <div className="canal-fila canal-pie">
        <button className="primary" onClick={() => cambiar({ ...conf, canales: [...conf.canales, { id: nuevoId(), nombre: '', redes: [] }] })}>
          <Icono de="mas" /> Añadir canal
        </button>
        <span className="small muted" aria-live="polite">
          {estado === 'guardando' ? 'Guardando…' : estado === 'guardado' ? 'Guardado.' : estado === 'error' ? 'No se pudo guardar. Intenta otra vez.' : ''}
        </span>
      </div>
      <div className="canal">
        <strong>Carpeta de entrega</strong>
        <span className="small muted">Cada video terminado va a canales/&lt;canal&gt;/&lt;video&gt;-&lt;fecha&gt;, con su miniatura y publicar.md.</span>
        <div className="canal-fila">
          <input className="mono" aria-label="Carpeta de entrega" placeholder={conf.porDefecto} value={conf.carpeta} onChange={(e) => cambiar({ ...conf, carpeta: e.target.value })} />
          {!enLaWeb && (
            <button className="ghost" title={raiz} onClick={() => void api<{ ruta: string }>('/api/canales/carpeta', {}).then((r) => abrirRuta(r.ruta)).catch(() => {})}>
              <Icono de="carpeta" /> Abrir
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
