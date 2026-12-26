// La beta del diseño nuevo, junto a La Fábrica de siempre: enseña la interfaz de `web/` (la arma `npm run beta`) y le pasa a La
// Fábrica que ya tienes abierta todo lo demás (`/api` y los WebSocket). No trae servidor, ni datos, ni agentes: los hilos y los
// videos son los tuyos, y cerrarla o borrar su carpeta no toca nada. Solo usa Node, sin paquetes.
//
//   node servidor.mjs [--no-open]      PUERTO_FABRICA (4848), PORT (4855)
import { spawn } from 'node:child_process'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = join(dirname(fileURLToPath(import.meta.url)), 'web')
const FABRICA = process.env.PUERTO_FABRICA ?? '4848'
const PORT = process.env.PORT ?? '4855'
const URL_BETA = `http://localhost:${PORT}`
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm' }

/**
 * Las cabeceras de una petición, dichas para La Fábrica: solo cambian las direcciones de la beta por las suyas. Las de cualquier
 * otra página llegan tal cual, y La Fábrica las rechaza como siempre (server/origen.ts): la beta no abre ninguna puerta.
 */
function cabeceras(h) {
  const suya = (v) => v?.replace(new RegExp(`^(http://)?(localhost|127\\.0\\.0\\.1):${PORT}(?=/|$)`), `$1$2:${FABRICA}`)
  const r = { ...h, host: suya(h.host) ?? '' }
  if (h.origin) r.origin = suya(h.origin)
  if (h.referer) r.referer = suya(h.referer)
  return r
}
const aLaFabrica = (req) => request({ host: '127.0.0.1', port: FABRICA, method: req.method, path: req.url, headers: cabeceras(req.headers) })

/** Y de vuelta: lo que La Fábrica dice de su propia dirección (los permisos del visor 3D, a dónde ir) vale aquí con la de la beta. */
function devueltas(h) {
  const r = { ...h }
  for (const k of ['content-security-policy', 'location']) if (r[k]) r[k] = r[k].replace(new RegExp(`(//(?:localhost|127\\.0\\.0\\.1)):${FABRICA}(?=/|$)`, 'g'), `$1:${PORT}`)
  return r
}

const viva = () => fetch(`http://localhost:${FABRICA}/api/state`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false)
const CERRADA = `<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>La Fábrica Beta</title>
<body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#9bdcd6;color:#0b2f30;font:18px/1.5 'Segoe UI',system-ui,sans-serif">
<h1 style="margin:0 0 8px;font-size:40px;letter-spacing:-.03em">Abre La Fábrica</h1><p style="margin:0">La beta usa tus videos y tus cuentas de la que ya tienes. Ábrela como siempre y esta ventana sigue sola.</p></body></html>`

function archivo(res, ruta) {
  const s = statSync(ruta, { throwIfNoEntry: false })
  if (!s?.isFile()) return false
  // Los de `assets/` llevan su huella en el nombre: no cambian nunca.
  res.writeHead(200, { 'content-type': TIPOS[extname(ruta)] ?? 'application/octet-stream', 'content-length': s.size, 'cache-control': ruta.includes(`${sep}assets${sep}`) ? 'max-age=31536000, immutable' : 'no-cache' })
  createReadStream(ruta).pipe(res)
  return true
}

const servidor = createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) {
    const va = aLaFabrica(req)
    va.on('response', (r) => {
      res.writeHead(r.statusCode, devueltas(r.headers))
      r.pipe(res)
    })
    va.on('error', () => {
      if (res.headersSent) return res.destroy()
      res.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'La Fábrica está cerrada: ábrela y vuelve a intentarlo.' }))
    })
    res.on('close', () => va.destroy())
    return void req.pipe(va)
  }
  let camino
  try {
    camino = normalize(decodeURIComponent(new URL(req.url, URL_BETA).pathname))
  } catch {
    return res.writeHead(400).end()
  }
  if (camino !== sep && !camino.endsWith('index.html') && archivo(res, join(WEB, camino))) return
  if (extname(camino) && !camino.endsWith('.html')) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': TIPOS['.html'], 'cache-control': 'no-cache' })
  if (!(await viva())) return res.end(CERRADA)
  // El diseño nuevo es el de partida; quien elija otro en Opciones → Apariencia se queda con el suyo. La bienvenida ya se vio en
  // La Fábrica de siempre: para el navegador esta es otra página y volvería a salir.
  res.end(readFileSync(join(WEB, 'index.html'), 'utf8').replace('<title>La Fábrica</title>', "<title>La Fábrica Beta</title><script>for (const [k, v] of [['tema', 'escritorio'], ['bienvenida', 'vista']]) localStorage.getItem(k) ?? localStorage.setItem(k, v)</script>"))
})

servidor.on('upgrade', (req, socket, cabeza) => {
  const va = aLaFabrica(req)
  va.on('upgrade', (r, otro, resto) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${r.rawHeaders.map((v, i) => (i % 2 ? `${v}\r\n` : `${v}: `)).join('')}\r\n`)
    if (resto.length) socket.write(resto)
    if (cabeza.length) otro.write(cabeza)
    otro.pipe(socket).pipe(otro)
    otro.on('error', () => socket.destroy())
    socket.on('error', () => otro.destroy())
    socket.on('close', () => otro.destroy())
    otro.on('close', () => socket.destroy())
  })
  va.on('response', () => socket.destroy())
  va.on('error', () => socket.destroy())
  socket.on('error', () => va.destroy())
  va.end()
})

/** Una ventana sin barra de direcciones (Edge, que Windows trae); en Mac y Linux, el navegador de siempre. */
function abrir() {
  if (process.argv.includes('--no-open')) return
  const [cmd, ...args] = process.platform === 'win32' ? ['cmd', '/c', 'start', '', 'msedge', `--app=${URL_BETA}`] : [process.platform === 'darwin' ? 'open' : 'xdg-open', URL_BETA]
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
}

servidor.on('error', (e) => {
  // Ya estaba abierta: solo se enseña otra vez.
  if (e.code === 'EADDRINUSE') return abrir()
  throw e
})
// Solo esta computadora, nunca la red.
servidor.listen(PORT, '127.0.0.1', () => {
  console.log(`La Fábrica Beta en ${URL_BETA}. Deja esta ventana abierta mientras la uses; ciérrala para apagarla.`)
  abrir()
})
