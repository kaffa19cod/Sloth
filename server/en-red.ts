/**
 * La Fábrica desde otra computadora de tu red (ADR 0035): la misma interfaz de la ventana, abierta en el navegador de una
 * laptop que va directo a esta computadora, sin pasar por internet: es lo más fluido, y no pide dominio ni cuenta. Esta
 * computadora hace todo el trabajo; la otra solo dibuja la página.
 *
 * Es una puerta aparte (el puerto de La Fábrica más dos, 4850 en la app instalada), apagada hasta que se enciende en
 * Opciones. Atiende a la red privada y a Tailscale, con el que sirve también fuera de casa. Entra solo un navegador que se
 * conectó con un código de Opciones, de un solo uso y por `VIDA_CODIGO`: recibe una cookie y aquí queda su resumen, así
 * que al reiniciar no se vuelve a pedir. Quitar un dispositivo lo saca al momento.
 *
 * Lo que trae la sesión pasa al servidor de La Fábrica (`pasar`), que lo reconoce con `esSuya` y no por su `Host`: por esta
 * puerta cualquiera puede escribir `Host: localhost`. Va por http, así que en una red ajena se usa con Tailscale, que cifra.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { BlockList, type Socket } from 'node:net'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { type CodigoRed, CODIGO_CORTO, type EstadoRed, limpiarCodigo, nombreDispositivo, verCodigo, VIDA_CODIGO } from '../shared/web.ts'
import { direcciones } from './celular.ts'
import { guardar } from './disco.ts'
import { cuerpo, json } from './http.ts'
import { cookies, leerHasta, nuevoCorto } from './web.ts'

const COOKIE = 'lafabrica_red'
/** Un año: es una computadora tuya, y se quita en Opciones. */
const VIDA_COOKIE = 365 * 24 * 3600
/** Códigos equivocados desde una dirección en `VENTANA_FALLOS` antes de dejar de aceptárselos. */
const FALLOS = 20
const VENTANA_FALLOS = 10 * 60_000
/** Cada cuánto se anota a lo más que un dispositivo entró. */
const ANOTAR_VISTO = 10 * 60_000

interface Dispositivo { id: string; nombre: string; hash: string; creado: string; visto: string }
/** `data/en-red.json`. */
interface Conf { activo: boolean; dispositivos: Dispositivo[] }

const PRIVADAS = new BlockList()
for (const [red, bits] of [['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) PRIVADAS.addSubnet(red, bits, 'ipv4')
/** Si esa dirección es de una red privada o de Tailscale. */
export const esPrivada = (ip: string) => PRIVADAS.check(ip.replace(/^::ffff:/, ''), 'ipv4')

const resumen = (s: string) => createHash('sha256').update(s).digest('hex')
const iguales = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export function enRed({ app, puerto, pasar }: { app: string; puerto: number; pasar: Pick<Server, 'emit'> }) {
  const archivo = join(app, 'data', 'en-red.json')
  const suyo = puerto + 2
  const equipo = hostname().toLowerCase()
  let conf: Conf = { activo: false, dispositivos: [] }
  try {
    conf = { ...conf, ...JSON.parse(readFileSync(archivo, 'utf8')) }
  } catch { /* Sin archivo, o dañado: apagada. */ }
  let error = ''
  let codigo: { corto: string; vence: number } | null = null
  const fallos = new Map<string, number[]>()
  /** Las peticiones que pasaron por esta puerta con su sesión. */
  const suyas = new WeakSet<IncomingMessage>()
  /** Los WebSockets abiertos, con su dispositivo: al quitarlo se cortan. */
  const abiertos = new Map<Socket, string>()

  const escribir = () => (mkdirSync(join(app, 'data'), { recursive: true }), guardar(archivo, JSON.stringify(conf, null, 2)))

  function dispositivoDe(req: IncomingMessage): Dispositivo | undefined {
    const llave = cookies(req)[COOKIE]
    if (!llave) return undefined
    const h = resumen(llave)
    const d = conf.dispositivos.find((x) => iguales(x.hash, h))
    if (d && Date.now() - Date.parse(d.visto) > ANOTAR_VISTO) {
      d.visto = new Date().toISOString()
      escribir()
    }
    return d
  }
  /** Que no la pida otra página: `SameSite` no distingue puertos, así que otra web de esta computadora sería «la misma». */
  const deOtraPagina = (req: IncomingMessage) => !!req.headers.origin && req.headers.origin !== `http://${req.headers.host}`

  const servidor = createServer((req, res) => {
    if (!esPrivada(req.socket.remoteAddress ?? '')) return void req.socket.destroy()
    if (deOtraPagina(req)) return void json(res, 403, { error: 'La Fábrica solo atiende a su propia página.' })
    const ruta = (req.url ?? '/').split('?')[0]
    if (ruta === '/en-red/entrar' && req.method === 'POST') {
      return void entrar(req, res).catch((e) => !res.headersSent && json(res, 500, { error: e instanceof Error ? e.message : String(e) }))
    }
    res.setHeader('content-security-policy', "frame-ancestors 'self'")
    if (!dispositivoDe(req)) {
      if (req.method === 'GET' && !ruta.startsWith('/api/') && (req.headers.accept ?? '').includes('text/html')) return paginaEntrar(res)
      return void json(res, 401, { error: 'Esta computadora ya no está conectada a tu Fábrica. Recarga la página para conectarla otra vez.' })
    }
    // Lo que guarda este navegador es suyo: la dirección no cambia, como con el túnel, y aquí pisaría lo de la ventana.
    if (ruta === '/api/web/guardado') return void json(res, 404, { error: 'No existe' })
    suyas.add(req)
    pasar.emit('request', req, res)
  })

  servidor.on('upgrade', (req, socket: Socket, head) => {
    const d = esPrivada(socket.remoteAddress ?? '') && !deOtraPagina(req) ? dispositivoDe(req) : undefined
    if (!d) return void socket.destroy()
    suyas.add(req)
    abiertos.set(socket, d.id)
    socket.once('close', () => abiertos.delete(socket))
    pasar.emit('upgrade', req, socket, head)
  })
  servidor.on('error', (e: NodeJS.ErrnoException) => {
    error = e.code === 'EADDRINUSE' ? `El puerto ${suyo} ya lo usa otro programa.` : e.message
    console.error(`La Fábrica en tu red: ${error}`)
  })

  async function entrar(req: IncomingMessage, res: ServerResponse) {
    // Solo por una dirección de esta computadora: el nombre de otra página que apunte aquí no sirve (DNS rebinding).
    const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase()
    if (![equipo, `${equipo}.local`, '127.0.0.1', ...direcciones().map((d) => d.ip)].includes(host)) return void json(res, 403, { error: 'Abre la dirección que sale en Opciones de La Fábrica.' })
    const ahora = Date.now()
    const ip = req.socket.remoteAddress ?? ''
    const malos = (fallos.get(ip) ?? []).filter((t) => t > ahora - VENTANA_FALLOS)
    if (malos.length >= FALLOS) return void json(res, 429, { error: 'Demasiados códigos equivocados. Espera unos minutos.' })
    let escrito = ''
    try {
      escrito = limpiarCodigo(String(JSON.parse((await leerHasta(req, 1024))?.toString('utf8') ?? '{}').codigo ?? ''))
    } catch { /* Sin un código legible, no entra. */ }
    if (!codigo || codigo.vence < ahora || !CODIGO_CORTO.test(escrito) || !iguales(escrito, codigo.corto)) {
      fallos.set(ip, [...malos, ahora])
      return void json(res, 403, { error: 'Ese código no vale: se usa una sola vez y dura 10 minutos. Pide otro en Opciones de La Fábrica, en tu computadora.' })
    }
    codigo = null
    fallos.delete(ip)
    const llave = randomBytes(32).toString('base64url')
    const cuando = new Date(ahora).toISOString()
    conf.dispositivos.push({ id: randomBytes(12).toString('base64url'), nombre: nombreDispositivo(req.headers['user-agent'] ?? ''), hash: resumen(llave), creado: cuando, visto: cuando })
    escribir()
    // Empieza con lo de la ventana de esta computadora (server/web.ts lo guarda): el tema, los avisos ya leídos.
    let guardado: unknown = {}
    try {
      guardado = JSON.parse(readFileSync(join(app, 'data', 'web', 'escritorio.json'), 'utf8'))
    } catch { /* La ventana aún no lo sube. */ }
    res.setHeader('set-cookie', `${COOKIE}=${llave}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${VIDA_COOKIE}`)
    json(res, 200, { ok: true, guardado })
  }

  function encender() {
    error = ''
    if (!servidor.listening) servidor.listen(suyo, '0.0.0.0', () => console.log(`Otra computadora de tu red entra por el puerto ${suyo}`))
  }
  function apagar() {
    codigo = null
    if (servidor.listening) servidor.close()
    servidor.closeAllConnections()
    for (const s of abiertos.keys()) s.destroy()
  }

  function estado(req: IncomingMessage): EstadoRed {
    const yo = suyas.has(req) ? dispositivoDe(req)?.id : undefined
    return {
      activo: conf.activo,
      error: error || undefined,
      // Solo por donde se deja entrar (`esPrivada`). El nombre primero: no cambia cuando el router da otra dirección.
      direcciones: [{ url: `http://${equipo}:${suyo}`, tipo: 'nombre' }, ...direcciones().flatMap((d) => (d.tipo === 'otra' ? [] : [{ url: `http://${d.ip}:${suyo}`, tipo: d.tipo }]))],
      dispositivos: conf.dispositivos.map(({ id, nombre, creado, visto }) => ({ id, nombre, creado, visto, este: id === yo || undefined })).sort((a, b) => b.visto.localeCompare(a.visto))
    }
  }

  if (conf.activo) encender()

  return {
    /** Si la petición entró por esta puerta, con su sesión. */
    esSuya: (req: IncomingMessage) => suyas.has(req),
    async api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
      if (path === '/api/en-red' && req.method === 'GET') return json(res, 200, estado(req))
      if (path === '/api/en-red' && req.method === 'POST') {
        const { activo } = await cuerpo<{ activo?: boolean }>(req)
        conf.activo = !!activo
        escribir()
        if (conf.activo) {
          encender()
          // `listen` avisa del puerto ocupado un momento después.
          await new Promise((ok) => setTimeout(ok, 150))
        }
        json(res, 200, estado(req))
        // Después de contestar: puede que la apague la otra computadora.
        if (!conf.activo) setTimeout(() => conf.activo || apagar(), 100)
        return true
      }
      if (path === '/api/en-red/codigo' && req.method === 'POST') {
        if (!conf.activo) return json(res, 409, { error: 'Enciéndela primero.' })
        codigo = { corto: nuevoCorto(), vence: Date.now() + VIDA_CODIGO }
        return json(res, 200, { codigo: verCodigo(codigo.corto), vence: new Date(codigo.vence).toISOString() } satisfies CodigoRed)
      }
      if (path === '/api/en-red/quitar' && req.method === 'POST') {
        const { id } = await cuerpo<{ id?: string }>(req)
        conf.dispositivos = conf.dispositivos.filter((d) => d.id !== id)
        escribir()
        json(res, 200, estado(req))
        for (const [s, d] of abiertos) if (d === id) s.destroy()
        return true
      }
      return false
    }
  }
}

/** Donde se escribe el código. Con `#c=…` (el enlace de Opciones) entra sola. */
function paginaEntrar(res: ServerResponse) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
  res.end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Entrar a La Fábrica</title>
<style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f0e0c;color:#ede6d6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:400px;padding:24px}
h1{font-size:22px;margin:0 0 8px}
p{color:#9a907f;margin:0 0 16px}
form{display:flex;gap:8px}
input{flex:1;min-width:0;padding:10px 12px;font:600 18px ui-monospace,Consolas,monospace;letter-spacing:2px;text-transform:uppercase;color:inherit;background:transparent;border:1px solid #9a907f;border-radius:8px}
button{padding:10px 16px;font:inherit;font-weight:600;color:#0f0e0c;background:#e8a33d;border:0;border-radius:8px;cursor:pointer}
#m{margin:12px 0 0;min-height:1.5em;color:#e8a33d}
</style></head>
<body><main><h1>Entrar a La Fábrica</h1>
<p>En tu computadora, abre Opciones → Otros dispositivos → «Desde otra computadora», pulsa «Conectar» y escribe aquí el código.</p>
<form><input name="c" aria-label="Código" placeholder="ABCDE-FGHJK" autocomplete="off" spellcheck="false" autofocus required><button>Entrar</button></form>
<p id="m" role="status"></p></main>
<script>
const f = document.querySelector('form'), m = document.getElementById('m')
async function entrar(codigo) {
  m.textContent = 'Entrando…'
  try {
    const r = await fetch('/en-red/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ codigo }) })
    const j = await r.json()
    if (!r.ok) return void (m.textContent = j.error)
    try { for (const [k, v] of Object.entries(j.guardado || {})) if (localStorage.getItem(k) === null) localStorage.setItem(k, v) } catch {}
    location.reload()
  } catch { m.textContent = 'No se pudo hablar con tu computadora.' }
}
f.onsubmit = (e) => { e.preventDefault(); entrar(f.c.value) }
const c = new URLSearchParams(location.hash.slice(1)).get('c')
if (c) { history.replaceState(null, '', location.pathname); entrar(c) }
</script></body></html>`)
}
