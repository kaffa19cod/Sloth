import { existsSync, lstatSync, readdirSync, readlinkSync, renameSync, rmSync, symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'

/**
 * Lo que La Fábrica guardaba en tu disco con el nombre de antes (sloth), pasado al de ahora al arrancar, una sola vez:
 * - el Python de las skills (`<versión>-sloth` → `<versión>-lafabrica`, se lanza por su ruta, así que solo se renombra);
 * - los node_modules que comparten los videos (`%LOCALAPPDATA%/sloth-modulos` → `lafabrica-modulos`), y los enlaces de
 *   los videos que llevaban ahí;
 * - `%APPDATA%/sloth`, si aún no hay `%APPDATA%/lafabrica`.
 * Si algo está en uso y no se deja, se intenta en el siguiente arranque.
 */
export function pasarDeAntes(trabajo: string, env: NodeJS.ProcessEnv = process.env) {
  const VIEJO = 'sloth'
  const intentar = (f: () => void) => {
    try {
      f()
    } catch {}
  }
  const pythones = join(env.APPDATA ?? '', 'youtube', 'piezas', 'python')
  if (env.APPDATA && existsSync(pythones))
    for (const id of readdirSync(pythones))
      if (id.endsWith(`-${VIEJO}`)) {
        const nuevo = join(pythones, id.slice(0, -VIEJO.length) + 'lafabrica')
        if (!existsSync(nuevo)) intentar(() => renameSync(join(pythones, id), nuevo))
      }

  const local = env.LOCALAPPDATA || join(homedir(), '.cache')
  const modulosViejos = join(local, `${VIEJO}-modulos`)
  const modulos = join(local, 'lafabrica-modulos')
  if (existsSync(modulosViejos) && !existsSync(modulos)) {
    intentar(() => renameSync(modulosViejos, modulos))
    // Los videos enlazaban su node_modules a la carpeta vieja: se enlazan a la nueva.
    if (existsSync(modulos) && existsSync(trabajo))
      for (const card of readdirSync(trabajo))
        intentar(() => {
          for (const video of readdirSync(join(trabajo, card))) {
            const nm = join(trabajo, card, video, 'node_modules')
            intentar(() => {
              if (!lstatSync(nm).isSymbolicLink()) return
              const destino = relative(modulosViejos, readlinkSync(nm))
              if (destino.startsWith('..')) return
              rmSync(nm, { force: true })
              symlinkSync(join(modulos, destino), nm, process.platform === 'win32' ? 'junction' : 'dir')
            })
          }
        })
  }

  if (env.APPDATA && existsSync(join(env.APPDATA, VIEJO)) && !existsSync(join(env.APPDATA, 'lafabrica')))
    intentar(() => renameSync(join(env.APPDATA!, VIEJO), join(env.APPDATA!, 'lafabrica')))
}
