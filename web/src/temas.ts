import { useSyncExternalStore } from 'react'

/**
 * Los temas de la interfaz (Opciones → Apariencia). Cada uno es un atributo en la raíz (`<html data-tema="…">`) y su
 * archivo de CSS en `web/src/temas/<id>.css`, que solo cambia variables y estilos bajo `:root[data-tema="<id>"]`: ningún
 * componente pregunta en qué tema está. Lo único que un tema puede encender aparte son los fondos de signos
 * (`CampoAscii.tsx`), el movimiento de los controles (`Movimiento.tsx`) y la mesa (`mesa`: la barra de abajo y las
 * ventanas de `Mesa.tsx` en vez de la barra lateral, en `App.tsx`), que lo leen de aquí. «Escritorio» es el
 * que se abre la primera vez; «La Fábrica», el de antes: sin atributo, sin fondos y sin movimiento. Se guarda en el navegador, como las demás opciones de la interfaz (desde la
 * web, sube a la computadora con lo demás, `web.ts`).
 *
 * Un tema nuevo: su entrada en `TEMAS` y su archivo en `temas/`, importado en `main.tsx`.
 */
export const TEMAS = {
  lafabrica: { nombre: 'La Fábrica', descripcion: 'Oscuro cálido con acento ámbar y la barra lateral, el de antes.', fondos: false, movimiento: false, claro: false, mesa: false },
  claro: { nombre: 'Claro', descripcion: 'Fondo claro y cálido con acento ámbar, para trabajar de día.', fondos: false, movimiento: false, claro: true, mesa: false },
  cristal: { nombre: 'Cristal', descripcion: 'Grises neutros, controles de cristal con el color de cada agente, fondos de signos que siguen al puntero y transiciones suaves.', fondos: true, movimiento: true, claro: false, mesa: false },
  escritorio: { nombre: 'Escritorio', descripcion: 'Tus videos en montones sobre una mesa y cada apartado en su carpeta de color.', fondos: false, movimiento: false, claro: true, mesa: true }
} as const

export type Tema = keyof typeof TEMAS
const CLAVE = 'tema'
const esTema = (t: unknown): t is Tema => typeof t === 'string' && Object.hasOwn(TEMAS, t)

function leido(): Tema {
  try {
    // El diseño nuevo se estrena una vez, aunque tuvieras otro tema puesto; el que elijas después se queda.
    if (!localStorage.getItem('estreno-escritorio')) {
      localStorage.setItem('estreno-escritorio', '1')
      localStorage.setItem(CLAVE, 'escritorio')
    }
    const t = localStorage.getItem(CLAVE)
    return esTema(t) ? t : 'escritorio'
  } catch {
    return 'escritorio'
  }
}

let actual: Tema = leido()
const quienes = new Set<() => void>()

/** Pone el tema en la raíz. Al arrancar (`main.tsx`), antes de dibujar nada, para que no se vea el otro un instante. */
export function aplicarTema(tema: Tema = actual) {
  if (tema === 'lafabrica') delete document.documentElement.dataset.tema
  else document.documentElement.dataset.tema = tema
  // La barra de título y el fondo de la ventana (electron/main.ts), del color del tema.
  const estilo = getComputedStyle(document.documentElement)
  window.lafabrica?.pintar?.((estilo.getPropertyValue('--mesa') || estilo.getPropertyValue('--bg')).trim(), TEMAS[tema].claro)
}

/** Cambia de tema al instante y lo recuerda. */
export function ponerTema(tema: Tema) {
  actual = tema
  try {
    localStorage.setItem(CLAVE, tema)
  } catch {}
  aplicarTema(tema)
  for (const f of quienes) f()
}

export function useTema(): Tema {
  return useSyncExternalStore(
    (f) => (quienes.add(f), () => void quienes.delete(f)),
    () => actual
  )
}

/** Lo que el tema enciende aparte de sus colores. */
export const useDelTema = () => TEMAS[useTema()]
/** Si el tema de ahora lleva mesa, para lo que corre fuera de un componente (la ruta de `App.tsx`). */
export const conMesa = () => TEMAS[actual].mesa
