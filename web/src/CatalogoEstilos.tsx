import { type CSSProperties, useState } from 'react'
import { NUEVO_ESTILO } from '../../shared/crear-estilo'
import type { Card, SessionMeta } from '../../shared/types'
import { CampoAscii } from './CampoAscii'
import { Icon } from './Composer'
import { agrupar, GRUPOS, type Grupo, guardarLugar, lugarDe, lugaresGuardados } from './categorias'
import { Confirm } from './Confirm'
import { Desplegable } from './Desplegable'
import { archivarEstilo, ImportarEstilo } from './Estilos'
import { Icono } from './Iconos'
import { filtrarBarra } from './menu-estilos'
import { Portada, usePortadas } from './Mesa' // mesa
import { useDelTema } from './temas'
import './CatalogoEstilos.css'

export function CatalogoEstilos({ cards, sessions, puedeCrear, abrir }: {
  cards: Card[]
  sessions: SessionMeta[]
  puedeCrear: boolean
  abrir(cardId: string): void
}) {
  const [consulta, setConsulta] = useState('')
  const [fallo, setFallo] = useState('')
  const [grupo, setGrupo] = useState<'todos' | 'usados' | 'tuyos' | 'archivados'>('todos')
  const [tipo, setTipo] = useState<Grupo>()
  const [moviendo, setMoviendo] = useState<Card>()
  const usos = new Set(sessions.map((s) => s.cardId))
  // mesa: cada estilo enseña la portada de su último video.
  const { mesa } = useDelTema()
  const { deCard } = usePortadas(cards, null, mesa)
  const estilos = filtrarBarra(
    cards.filter((card) => card.id !== NUEVO_ESTILO && !card.archivado && !!card.etapas?.length)
      .map((card) => ({ id: card.id, titulo: card.title, skill: card.skill, card })),
    consulta.trim()
  )

  // Primero los que ya tienen portada: los que has usado. Los demás conservan su orden.
  if (mesa && !consulta.trim()) estilos.sort((a, b) => Number(!!deCard(b.card)) - Number(!!deCard(a.card)))

  if (mesa) {
    const de = { todos: estilos.map((e) => e.card), usados: estilos.map((e) => e.card).filter((c) => usos.has(c.id)), tuyos: estilos.map((e) => e.card).filter((c) => c.tuya), archivados: cards.filter((c) => c.archivado && c.etapas?.length) }
    const lista = de[grupo]
    const grupos = agrupar(lista)
    const archivar = (card: Card, si: boolean) => (setFallo(''), void archivarEstilo(card.id, si).catch((e) => setFallo(`No se pudo ${si ? 'archivar' : 'recuperar'} «${card.title}»: ${e instanceof Error ? e.message : String(e)}`)))
    return <section className="estilos-mesa" aria-labelledby="catalogo-estilos-titulo">
      <header className="ventana-cabeza">
        <h1 id="catalogo-estilos-titulo">Estilos</h1>
        <label className="mis-buscar"><Icono de="buscar" /><input value={consulta} onChange={(e) => setConsulta(e.target.value)} type="search" placeholder="Buscar un estilo" aria-label="Buscar estilos" /></label>
        <ImportarEstilo />
        <button className="boton fuerte" disabled={!puedeCrear} onClick={() => abrir(NUEVO_ESTILO)}><Icono de="mas" /> Crear un estilo</button>
      </header>
      <div className="estilos-mesa-cuerpo">
        <div className="estilos-filtros">
          <div className="chips" role="group" aria-label="Tipo de estilo">
            <button className="chip-mesa" aria-pressed={!grupos.some((g) => g.id === tipo)} onClick={() => setTipo(undefined)}>Todos <b>{lista.length}</b></button>
            {grupos.map((g) => <button key={g.id} className="chip-mesa" aria-pressed={tipo === g.id} onClick={() => setTipo(g.id)}>{g.nombre} <b>{g.total}</b></button>)}
          </div>
          <Desplegable campo nombre="Cuáles" valor={grupo} opciones={([['todos', 'Todos tus estilos'], ['usados', 'Los que usas'], ['tuyos', 'Hechos por ti'], ['archivados', 'Archivados']] as const).filter(([id]) => id === 'todos' || de[id].length).map(([value, label]) => ({ value, label, detalle: String(de[value].length) }))} onCambio={(id) => setGrupo(id as typeof grupo)} />
        </div>
        {fallo && <p className="bad small" role="alert">{fallo}</p>}
        {grupos.filter((g) => g.id === tipo || !grupos.some((x) => x.id === tipo)).map((g) => <section key={g.id} className="estilos-grupo">
          <h2>{g.nombre}</h2>
          <div className="estilos-subs">
            {g.subs.map((sub) => <section key={sub.nombre} style={{ '--n': sub.cards.length } as CSSProperties}>
              <h3>{sub.nombre} <b>{sub.cards.length}</b></h3>
              <ul className="estilos-rejilla">
                {sub.cards.map((card) => <li key={card.id}>
                  <button className="estilo-carta" onClick={() => abrir(card.id)} aria-label={`Usar el estilo ${card.title}`} title={card.description}>
                    <Portada src={deCard(card)} icono={card.icon} />
                    <strong>{card.title}</strong>
                    <small>{card.description}</small>
                  </button>
                  <span className="estilo-botones">
                    <button title="Cambiarlo de grupo" aria-label={`Cambiar de grupo ${card.title}`} onClick={() => setMoviendo(card)}><Icono de="carpeta" /></button>
                    <button title={card.archivado ? 'Recuperarlo' : 'Archivarlo: deja de salir en tus listas y sus videos se quedan'} aria-label={`${card.archivado ? 'Recuperar' : 'Archivar'} ${card.title}`} onClick={() => archivar(card, !card.archivado)}><Icono de={card.archivado ? 'reabrir' : 'archivar'} /></button>
                  </span>
                </li>)}
              </ul>
            </section>)}
          </div>
        </section>)}
        {!lista.length && <p className="muted" role="status">{consulta.trim() ? 'No hay estilos que coincidan con la búsqueda.' : 'No hay estilos aquí.'}</p>}
      </div>
      {moviendo && <MoverEstilo card={moviendo} cards={cards} onCerrar={() => setMoviendo(undefined)} />}
    </section>
  }

  return <section className="catalogo-estilos fondo-ramas" aria-labelledby="catalogo-estilos-titulo">
    <CampoAscii variante="ramas" />
    <div className="catalogo-estilos-contenido">
      <header className="catalogo-estilos-cabecera superficie-ascii">
        <CampoAscii variante="orbita" />
        <div>
          <h1 id="catalogo-estilos-titulo">Estilos</h1>
          <p>Elige un estilo para tu próximo video o crea uno con tus propias referencias.</p>
        </div>
        <div className="catalogo-estilos-acciones">
          <ImportarEstilo />
          <button type="button" className="boton catalogo-estilos-crear" disabled={!puedeCrear} onClick={() => abrir(NUEVO_ESTILO)}>
            <Icono de="mas" /> Crear estilo
          </button>
        </div>
      </header>
      <label className="catalogo-estilos-buscar">
        <Icono de="buscar" />
        <input value={consulta} onChange={(e) => setConsulta(e.target.value)}
          type="search" placeholder="Buscar estilos" aria-label="Buscar estilos" />
      </label>
      {fallo && <p className="bad small" role="alert">{fallo}</p>}
      <ul className="catalogo-estilos-lista">
        {estilos.map(({ card }) => <li key={card.id} className="catalogo-estilos-card">
          <div className="catalogo-estilos-identidad">
            <span className="catalogo-estilos-icono" aria-hidden="true"><Icon icon={card.icon ?? 'claqueta'} /></span>
            {card.version && <span className="estilo-version">v{card.version}</span>}
          </div>
          <h2>{card.title}</h2>
          <p>{card.description}</p>
          <div className="catalogo-estilos-pie">
            <button type="button" className="boton" onClick={() => abrir(card.id)} aria-label={`Usar estilo ${card.title}`}>
              Usar estilo <Icono de="flecha" />
            </button>
            <button type="button" className="ghost small" title="Archivar: deja de salir aquí y en el inicio. Lo desarchivas en Opciones" aria-label={`Archivar ${card.title}`} onClick={() => (setFallo(''), archivarEstilo(card.id, true).catch((e) => setFallo(`No se pudo archivar «${card.title}»: ${e instanceof Error ? e.message : String(e)}`)))}>
              <Icono de="archivar" />
            </button>
          </div>
        </li>)}
      </ul>
      {!estilos.length && <p className="muted" role="status">
        {consulta.trim() ? 'No hay estilos que coincidan con la búsqueda.' : 'No hay estilos de video en el catálogo.'}
      </p>}
    </div>
  </section>
}

/** mesa: en qué grupo y subcategoría va un estilo. Una subcategoría tuya se crea al escribirla. */
function MoverEstilo({ card, cards, onCerrar }: { card: Card; cards: Card[]; onCerrar(): void }) {
  const [lugar, setLugar] = useState(() => lugarDe(card, lugaresGuardados()))
  const subs = [...new Set<string>([...GRUPOS[lugar.grupo].subs, ...cards.map((c) => lugarDe(c, lugaresGuardados())).filter((l) => l.grupo === lugar.grupo).map((l) => l.sub)])]
  return (
    <Confirm title={`¿Dónde va «${card.title}»?`} action="Guardar" onClose={onCerrar} onConfirm={async () => guardarLugar(card.id, { ...lugar, sub: lugar.sub.trim() || GRUPOS[lugar.grupo].subs[0] })}>
      <div className="estilo-mover">
        <div className="chips" role="group" aria-label="Grupo">
          {(Object.keys(GRUPOS) as Grupo[]).map((id) => <button key={id} className="chip-mesa" aria-pressed={lugar.grupo === id} onClick={() => setLugar({ grupo: id, sub: GRUPOS[id].subs[0] })}>{GRUPOS[id].nombre}</button>)}
        </div>
        <div className="chips" role="group" aria-label="Subcategoría">
          {subs.map((sub) => <button key={sub} className="chip-mesa" aria-pressed={lugar.sub === sub} onClick={() => setLugar({ ...lugar, sub })}>{sub}</button>)}
        </div>
        <label>O escribe una subcategoría nueva<input value={subs.includes(lugar.sub) ? '' : lugar.sub} maxLength={40} placeholder="Por ejemplo, Vehículos" onChange={(e) => setLugar({ ...lugar, sub: e.target.value })} /></label>
      </div>
    </Confirm>
  )
}
