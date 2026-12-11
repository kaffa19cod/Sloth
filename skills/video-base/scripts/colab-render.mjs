// Corre DENTRO de la máquina de Colab (lo sube render.cjs con `--colab`): dibuja con Remotion un paquete ya hecho en la
// computadora del usuario. No usa nada de La Fábrica: el @remotion/renderer de la misma versión que el proyecto se instala
// junto a este archivo, y Chrome lo baja Remotion.
//
//   node colab-render.mjs '<json>'   // { paquete, salida, id, inputProps, gl, ...las opciones de renderMedia }
import { createRequire } from 'node:module'
import { cpus } from 'node:os'

const op = JSON.parse(process.argv[2])
const desde = createRequire(`${process.cwd()}/package.json`)
const { ensureBrowser, openBrowser, renderMedia, selectComposition } = desde('@remotion/renderer')

const t0 = Date.now()
await ensureBrowser()
const chromiumOptions = { gl: op.gl }
const navegador = await openBrowser('chrome', { chromiumOptions, logLevel: 'error' })
const base = { serveUrl: op.paquete, chromiumOptions, logLevel: 'error', puppeteerInstance: navegador }
const composition = await selectComposition({ ...base, id: op.id, inputProps: op.inputProps })
const cuadros = op.frameRange ? op.frameRange[1] - op.frameRange[0] + 1 : composition.durationInFrames
// La máquina es solo para esto: todas las pestañas que tenga.
const concurrency = op.concurrency ?? cpus().length
console.log(`Render en Colab: ${cuadros} cuadros, ${concurrency} pestañas, gl=${op.gl} (Chrome listo en ${((Date.now() - t0) / 1000).toFixed(0)} s).`)
const inicio = Date.now()
let aviso = 0
await renderMedia({
  ...base,
  composition,
  inputProps: op.inputProps,
  codec: 'h264',
  outputLocation: op.salida,
  muted: op.muted,
  scale: op.scale ?? 1,
  crf: op.crf,
  x264Preset: op.x264Preset,
  pixelFormat: op.pixelFormat,
  colorSpace: op.colorSpace,
  concurrency,
  frameRange: op.frameRange,
  onProgress: ({ progress }) => {
    if (progress * 10 >= aviso + 1) {
      aviso = Math.floor(progress * 10)
      console.log(`${aviso * 10} %`)
    }
  }
})
const s = (Date.now() - inicio) / 1000
console.log(`Render en Colab: ${cuadros} cuadros en ${s.toFixed(0)} s (${(cuadros / s).toFixed(1)} por segundo).`)
await navegador.close({ silent: true })
