/**
 * Con cuántos videos trabajando a la vez La Fábrica deja de arrancar otro sin preguntar (ADR 0032). No es un tope: con 3 en una
 * computadora de 16 GB, una voz de 40 s llegó a tardar 22 min, pero los tres juntos acabaron antes que de dos en dos, y a
 * quien tiene más memoria no le estorban. Lo decide cada quien, cada vez.
 */
export const VIDEOS_SIN_AVISO = 2

/**
 * Cuántos videos trabajan a la vez cuando lo que espera está «En cola»: uno. Lo de la cola arranca solo cuando no queda
 * ningún video trabajando, y nunca junto a otro de su mismo estilo, que comparten plantilla y se pisan. Quien quiere dos a
 * la vez los manda con «Ya».
 */
export const COLA_A_LA_VEZ = 1

/** El aviso antes de arrancar un video con otro de su mismo estilo trabajando. */
export const AVISO_MISMO_ESTILO = 'Ya hay un video de este estilo trabajando. Dos del mismo estilo a la vez pueden pisarse (comparten su plantilla): lo seguro es ponerlo en cola.'

/** El aviso antes de arrancar `nuevos` videos más, si se pasa de `VIDEOS_SIN_AVISO`. Sin pasarse, nada. */
export function avisoDeVideos(trabajando: number, nuevos = 1): string | undefined {
  const total = trabajando + nuevos
  if (total <= VIDEOS_SIN_AVISO) return
  const ya = trabajando === 1 ? 'Ya hay 1 video trabajando' : trabajando ? `Ya hay ${trabajando} videos trabajando` : `Son ${total} videos`
  return `${ya}${trabajando ? ` y con ${nuevos === 1 ? 'este' : 'estos'} serían ${total}` : ''}. Con más de ${VIDEOS_SIN_AVISO} a la vez, la computadora puede ir lenta y el audio puede tardar bastante más, sobre todo con poca memoria.`
}
