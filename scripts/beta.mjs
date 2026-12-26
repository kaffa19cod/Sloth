// Arma en `dist/beta` la carpeta de la beta del diseño nuevo (`scripts/beta/`): la interfaz compilada, su servidor y su
// lanzador para Windows. Se abre junto a La Fábrica de siempre, sin tocarla.
import react from '@vitejs/plugin-react'
import { cpSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const SALIDA = join(REPO, 'dist', 'beta')
rmSync(SALIDA, { recursive: true, force: true })
cpSync(join(REPO, 'scripts', 'beta'), SALIDA, { recursive: true })
await build({
  root: join(REPO, 'web'),
  configFile: false,
  mode: 'production',
  logLevel: 'warn',
  plugins: [react()],
  build: { outDir: join(SALIDA, 'web'), emptyOutDir: true, chunkSizeWarningLimit: 4000 }
})
console.log(`La beta quedó en ${SALIDA}`)
