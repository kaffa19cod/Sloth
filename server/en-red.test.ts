import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { WebSocket, WebSocketServer } from 'ws'
import type { CodigoRed, EstadoRed } from '../shared/web.ts'
import { enRed, esPrivada } from './en-red.ts'

const app = mkdtempSync(join(tmpdir(), 'lafabrica-en-red-'))
mkdirSync(join(app, 'data', 'web'), { recursive: true })
writeFileSync(join(app, 'data', 'web', 'escritorio.json'), '{"tema":"claro"}')

const libre = createServer()
await new Promise<void>((ok) => libre.listen(0, '0.0.0.0', ok))
const suyo = (libre.address() as AddressInfo).port
await new Promise((ok) => libre.close(ok))

// La Fábrica de mentira: contesta si la petición entró por la puerta.
const lafabrica = createServer((req, res) => res.end(JSON.stringify({ url: req.url, suya: puerta.esSuya(req) })))
const wss = new WebSocketServer({ noServer: true })
lafabrica.on('upgrade', (req, socket, head) => (puerta.esSuya(req) ? wss.handleUpgrade(req, socket, head, (ws) => ws.send('hola')) : socket.destroy()))
const puerta = enRed({ app, puerto: suyo - 2, pasar: lafabrica })
const base = `http://127.0.0.1:${suyo}`

/** Lo que pide la ventana: va directo a `api`, como desde `server/index.ts`. */
async function local<T>(path: string, body?: unknown): Promise<T> {
  const srv = createServer((req: IncomingMessage, res: ServerResponse) => void puerta.api(req, res, path))
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok))
  try {
    return (await (await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}${path}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) })).json()) as T
  } finally {
    srv.closeAllConnections()
    srv.close()
  }
}
const entrar = (codigo: string) => fetch(`${base}/en-red/entrar`, { method: 'POST', body: JSON.stringify({ codigo }) })
/** Con el `Host` que se quiera, que `fetch` no deja poner. */
const conHost = (host: string, path: string, metodo = 'GET', cuerpo = '') =>
  new Promise<number>((ok, mal) => request({ host: '127.0.0.1', port: suyo, path, method: metodo, headers: { host } }, (r) => (r.resume(), ok(r.statusCode!))).on('error', mal).end(cuerpo))

after(async () => {
  await local('/api/en-red', { activo: false })
  await new Promise((ok) => setTimeout(ok, 150))
  rmSync(app, { recursive: true, force: true })
})

test('solo la red privada y Tailscale', () => {
  for (const ip of ['192.168.1.5', '10.0.0.2', '172.20.1.1', '100.101.1.2', '::ffff:192.168.1.5']) assert.ok(esPrivada(ip), ip)
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '']) assert.ok(!esPrivada(ip), ip)
})

test('sin sesión no pasa nada, ni diciendo que es localhost', async () => {
  assert.equal((await local<EstadoRed>('/api/en-red', { activo: true })).error, undefined)
  assert.equal((await fetch(`${base}/api/state`)).status, 401)
  assert.equal(await conHost(`localhost:${suyo - 2}`, '/api/state'), 401)
  assert.match(await (await fetch(base, { headers: { accept: 'text/html' } })).text(), /Entrar a La Fábrica/)
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`)
  await new Promise((ok) => ws.once('error', ok))
})

test('un código entra una sola vez, y solo por una dirección de esta computadora', async () => {
  const { codigo } = await local<CodigoRed>('/api/en-red/codigo', {})
  assert.equal((await entrar('ABCDE-FGHJK')).status, 403)
  assert.equal(await conHost('otra.example', '/en-red/entrar', 'POST', JSON.stringify({ codigo })), 403)
  const r = await entrar(codigo.toLowerCase())
  assert.equal(r.status, 200)
  assert.deepEqual((await r.json()).guardado, { tema: 'claro' })
  assert.equal((await entrar(codigo)).status, 403)

  const galleta = r.headers.get('set-cookie')!
  assert.match(galleta, /HttpOnly; SameSite=Strict/)
  const cookie = galleta.split(';')[0]
  // En el disco solo queda su resumen.
  assert.ok(!readFileSync(join(app, 'data', 'en-red.json'), 'utf8').includes(cookie.split('=')[1]))

  assert.deepEqual(await (await fetch(`${base}/api/state`, { headers: { cookie } })).json(), { url: '/api/state', suya: true })
  // Otra página no la usa, y lo guardado de la ventana no se pisa.
  assert.equal((await fetch(`${base}/api/state`, { headers: { cookie, origin: 'http://127.0.0.1:3000' } })).status, 403)
  assert.equal((await fetch(`${base}/api/web/guardado`, { method: 'PUT', headers: { cookie }, body: '{}' })).status, 404)

  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie } })
  assert.equal(await new Promise((ok) => ws.once('message', (m) => ok(String(m)))), 'hola')
  const cerrado = new Promise((ok) => ws.once('close', ok))
  const { dispositivos } = await local<EstadoRed>('/api/en-red')
  assert.equal(dispositivos.length, 1)
  await local('/api/en-red/quitar', { id: dispositivos[0].id })
  await cerrado
  assert.equal((await fetch(`${base}/api/state`, { headers: { cookie } })).status, 401)
})
