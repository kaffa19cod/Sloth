import type { Card } from '../../shared/types'

/**
 * Los grupos de los estilos (en `CatalogoEstilos.tsx` y en la tira de «Mis videos» y «Publicar»). Ninguna card dice de qué
 * tipo es, y las hechas o importadas por cada quien tampoco: sale de su título y su descripción. Si no acierta, se cambia
 * desde el estilo; eso se guarda en este dispositivo.
 */
export const GRUPOS = {
  '3d': { nombre: 'Animación 3D', subs: ['Explicar y divulgar', 'Historias y comedia', 'Videojuego retro', 'Animales'] },
  '2d': { nombre: 'Animación 2D', subs: ['Stickman', 'Gráficos animados'] },
  real: { nombre: 'Con video real', subs: ['Noticias y documental', 'Comedia', 'Videojuegos'] },
  otros: { nombre: 'Otros', subs: ['Sin clasificar'] }
} as const
export type Grupo = keyof typeof GRUPOS
export type Lugar = { grupo: Grupo; sub: string }
type CardConTexto = Pick<Card, 'id' | 'title' | 'description'>

const CLAVE = 'estilos-grupos'
export function lugaresGuardados(): Record<string, Lugar> {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '{}') ?? {}
  } catch {
    return {}
  }
}
/** Deja un estilo en ese grupo; sin `lugar`, vuelve al suyo. */
export function guardarLugar(id: string, lugar?: Lugar) {
  const todos = lugaresGuardados()
  if (lugar) todos[id] = lugar
  else delete todos[id]
  localStorage.setItem(CLAVE, JSON.stringify(todos))
}

export function lugarDe(card: CardConTexto, guardados: Record<string, Lugar> = {}): Lugar {
  const suyo = guardados[card.id]
  if (suyo && Object.hasOwn(GRUPOS, suyo.grupo) && suyo.sub) return suyo
  const texto = `${card.id} ${card.title} ${card.description ?? ''}`.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const dice = (re: RegExp) => re.test(texto)
  if (dice(/documental|noticier|noticias|gameplay|collage|\bgta\b|material real|tu grabacion/))
    return { grupo: 'real', sub: dice(/\bgta\b|gameplay/) ? 'Videojuegos' : dice(/comedia|sketch/) ? 'Comedia' : 'Noticias y documental' }
  if (dice(/stickman|palitos|monitos/)) return { grupo: '2d', sub: 'Stickman' }
  if (dice(/motion.graphics|vectorial|tipografia|\b2d\b|pizarra/)) return { grupo: '2d', sub: 'Gráficos animados' }
  if (dice(/\b3d\b|three\.?js|low.?poly|diorama|\bps2\b|playstation|voxel|blender/))
    return { grupo: '3d', sub: dice(/\bps2\b|playstation|videojuego|retro/) ? 'Videojuego retro' : dice(/comedia|novela|skit|sketch|chiste|con giro/) ? 'Historias y comedia' : dice(/animal|fauna/) ? 'Animales' : 'Explicar y divulgar' }
  return { grupo: 'otros', sub: 'Sin clasificar' }
}

/** Los estilos por grupo y, dentro, por subcategoría: las de siempre primero y luego las que tú pusiste. Sin las vacías. */
export function agrupar<C extends CardConTexto>(cards: C[], guardados = lugaresGuardados()) {
  const con = cards.map((card) => ({ card, ...lugarDe(card, guardados) }))
  return (Object.keys(GRUPOS) as Grupo[]).flatMap((id) => {
    const suyas = con.filter((c) => c.grupo === id)
    const subs = [...new Set<string>([...GRUPOS[id].subs, ...suyas.map((c) => c.sub)])]
      .map((nombre) => ({ nombre, cards: suyas.filter((c) => c.sub === nombre).map((c) => c.card) })).filter((s) => s.cards.length)
    return suyas.length ? [{ id, nombre: GRUPOS[id].nombre, total: suyas.length, subs }] : []
  })
}
