// Dibuja un kit HTML (`kit/pagina.html` con `seek(t)` y `window.DURATION`) en Chrome sin ventana y lo pasa a FFmpeg.
// Lo comparten `motion-graphics` y `video-low-poly` (ver sus `scripts/render.mjs`).
import { createServer } from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { abrirChrome } from './chrome.mjs'
import equipo from './equipo.cjs'
import { ajustesH264, codificadorH264, escribir, ffmpegTubo } from './ffmpeg.mjs'

// Cuántos Chrome dibujan a la vez el video (`--chromes` lo cambia, para medir): con 4, Motion graphics tarda 7 s en vez de
// 19, y los cuadros salen idénticos. A quien ya llena la tarjeta con uno no le sirve (Low-Poly pide 1).
const CHROMES = 4
// Cuántos cuadros puede ir el que más adelanta por delante del que se escribe.
const ADELANTO = 24
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' }

/**
 * Arranca un servidor local de solo lectura (`/kit/` → `kit`, `/p/` → `raiz`), abre Chrome sin ventana en
 * `/kit/pagina.html?<consulta>`, espera `window.listo`, y ejecuta `--fotos`, `--salida` o el manejador `antes`/`extra`.
 */
export async function renderizarKit({ skill, raiz, ancho, alto, fps, consulta, opciones: o, espera = 150, mensajeEspera = 'la página no cargó en 30 s', chromes = CHROMES, antes, extra, sinAccion }) {
  const servidor = createServer((req, res) => {
    const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const [, zona, ...resto] = ruta.split('/')
    const base = zona === 'kit' ? join(skill, 'kit') : zona === 'p' ? raiz : null
    const archivo = base && resolve(base, ...resto)
    if (!archivo || !(archivo + sep).startsWith(base + sep) || !existsSync(archivo) || !statSync(archivo).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'content-type': TIPOS[extname(archivo)] || 'application/octet-stream', 'cache-control': 'no-store' })
    createReadStream(archivo).pipe(res)
  })
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
  const puerto = servidor.address().port

  const inicio = Date.now()
  const sitio = o.salida ? await equipo.hacerSitio() : null
  const abrir = () => abrirChrome({ ancho, alto, gpu: 'si-hay' })
  const cargar = async (c) => {
    await c.enviar('Page.navigate', { url: `http://127.0.0.1:${puerto}/kit/pagina.html?${consulta}` })
    for (let i = 0; ; i++) {
      const estado = await c.evaluar('window.listo ? "listo" : window.fallo || ""').catch(() => '')
      if (estado === 'listo') break
      if (estado) throw new Error('la página falló:\n' + estado)
      if (i > espera) throw new Error(mensajeEspera)
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  const chrome = await abrir()
  if (sitio) await equipo.cederPaso()
  const ayudantes = []
  let salida = 0
  try {
    await cargar(chrome)
    const dura = await chrome.evaluar('window.DURATION')
    const sufijo = (await antes?.({ chrome, dura })) || ''

    if (await extra?.({ chrome, dura })) {
      // Manejado por la skill (p. ej. --portada o --semillas).
    } else if (o.fotos) {
      const carpeta = resolve(raiz, o.carpeta || 'revision/fotos')
      mkdirSync(carpeta, { recursive: true })
      for (const t of String(o.fotos).split(',').map(Number)) {
        await chrome.evaluar(`seek(${Math.min(t, dura)})`)
        const { imagen } = await chrome.capturar('jpeg', 92)
        writeFileSync(join(carpeta, `t${t.toFixed(2).padStart(6, '0')}.jpg`), await imagen)
      }
      console.log(`✓ ${String(o.fotos).split(',').length} fotos en ${carpeta} (${((Date.now() - inicio) / 1000).toFixed(0)} s)`)
    } else if (o.salida) {
      const n = Math.round(dura * fps)
      const destino = resolve(raiz, o.salida)
      mkdirSync(dirname(destino), { recursive: true })
      const cod = codificadorH264()
      const { p, fin } = ffmpegTubo(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', ...ajustesH264(cod, 14),
        '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', destino])
      // Varios Chrome a la vez: el mismo segundo da siempre el mismo cuadro, lo dibuje quien lo dibuje. Cada uno toma el
      // siguiente libre, y a FFmpeg van en orden. La captura se comprime mientras la página ya dibuja el siguiente.
      const listos = new Map()
      const avisos = new Set()
      const avisar = () => (avisos.forEach((f) => f()), avisos.clear())
      const cambio = () => new Promise((r) => avisos.add(r))
      let siguiente = 0
      let escritos = 0
      let fallo = null
      const dibujar = async (c) => {
        while (siguiente < n && !fallo) {
          if (siguiente - escritos >= ADELANTO) {
            await cambio()
            continue
          }
          const i = siguiente++
          await c.evaluar(`seek(${i / fps})`)
          const { imagen } = await c.capturar('jpeg', 95)
          imagen.catch(() => {})
          listos.set(i, imagen)
          avisar()
        }
      }
      const fallar = (e) => {
        fallo ??= e
        avisar()
      }
      dibujar(chrome).catch(fallar)
      // Los demás se suman cuando abren. Si no hay sitio para otro o no carga, los que están hacen el trabajo.
      const cuantos = o.chromes ? Number(o.chromes) : Math.min(chromes, Math.max(1, Math.floor(cpus().length / 3)), Math.ceil(n / 60))
      for (let k = 1; k < cuantos; k++) {
        const ayudar = async () => {
          const c = await abrir()
          ayudantes.push(c)
          try {
            await cargar(c)
          } catch {
            return
          }
          void equipo.cederPaso()
          await dibujar(c).catch(fallar)
        }
        ayudar().catch(() => {})
      }
      let avisado = Date.now()
      while (escritos < n) {
        if (fallo) throw fallo
        if (!listos.has(escritos)) {
          await cambio()
          continue
        }
        await escribir(p, await listos.get(escritos))
        listos.delete(escritos++)
        avisar()
        if (Date.now() - avisado > 15000) {
          avisado = Date.now()
          const s = (Date.now() - inicio) / 1000
          console.log(`  render: cuadro ${escritos} de ${n} (${s.toFixed(0)} s; faltan ~${((s / escritos) * (n - escritos)).toFixed(0)} s)`)
        }
      }
      p.stdin.end()
      await fin
      console.log(`✓ ${n} cuadros (${dura.toFixed(2)} s) en ${((Date.now() - inicio) / 1000).toFixed(0)} s${sufijo}`)
    } else {
      sinAccion?.()
    }
  } catch (e) {
    console.error('✗ render: ' + (e.message || e))
    salida = 1
  } finally {
    await Promise.all([chrome, ...ayudantes].map((c) => c.cerrar()))
    sitio?.fin()
    servidor.close()
  }
  process.exit(salida)
}
