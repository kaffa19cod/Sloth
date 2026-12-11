import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { WebSocketServer } from 'ws'
// @ts-expect-error: un script de la skill, sin tipos
import { conColab } from '../skills/video-base/scripts/colab.mjs'

// La API de Colab y el Jupyter de su máquina, de mentira: se prueba que colab.mjs pide la máquina, sube en pedazos, baja,
// corre código por el kernel con su token y la borra siempre, salga bien o mal.
async function colabDeMentira(t: TestContext) {
  const carpeta = mkdtempSync(join(tmpdir(), 'colab-test-'))
  const archivos = new Map<string, Buffer>()
  const borradas: string[] = []
  const tokens: (string | undefined)[] = []
  const leer = (req: IncomingMessage) => new Promise<string>((r) => { let s = ''; req.on('data', (d) => (s += d)); req.on('end', () => r(s)) })
  const servidor = createServer(async (req, res) => {
    const u = new URL(req.url!, 'http://x')
    const json = (j: unknown) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(j))
    if (u.pathname.startsWith('/v1beta/') || u.pathname.startsWith('/v1/')) assert.equal(req.headers.authorization, 'Bearer acceso')
    if (u.pathname.startsWith('/rt/')) tokens.push(req.headers['x-colab-runtime-proxy-token'] as string)
    if (u.pathname === '/v1beta/runtimespecs') return json({ runtimeSpecs: [
      { key: { accelerator: 'A100', variant: 'VARIANT_GPU', shape: 'SHAPE_STANDARD' }, eligible: false },
      { key: { accelerator: 'L4', variant: 'VARIANT_GPU', shape: 'SHAPE_STANDARD' }, eligible: true },
      { key: { accelerator: 'L4', variant: 'VARIANT_GPU', shape: 'SHAPE_HIGHMEM' }, eligible: true }
    ] })
    if (u.pathname === '/v1beta/runtimes' && req.method === 'POST') {
      assert.equal(JSON.parse(await leer(req)).runtimeSpec.shape, 'SHAPE_HIGHMEM')
      return json({ name: 'operations/1', done: false })
    }
    if (u.pathname === '/v1/operations/1') {
      const { port } = servidor.address() as AddressInfo
      return json({ name: 'operations/1', done: true, response: { name: 'runtimes/r1', connectionInfo: { url: `http://127.0.0.1:${port}/rt`, token: 'tok', expireTime: new Date(Date.now() + 3600_000).toISOString() } } })
    }
    if (u.pathname === '/v1beta/runtimes/r1' && req.method === 'DELETE') { borradas.push('r1'); return json({}) }
    if (u.pathname.startsWith('/rt/api/contents/') && req.method === 'PUT') {
      const nombre = decodeURIComponent(u.pathname.slice('/rt/api/contents/'.length))
      const { content, chunk } = JSON.parse(await leer(req))
      const pedazo = Buffer.from(content, 'base64')
      archivos.set(nombre, !chunk || chunk === 1 ? pedazo : Buffer.concat([archivos.get(nombre)!, pedazo]))
      return json({})
    }
    if (u.pathname.startsWith('/rt/files/')) return res.writeHead(200).end(archivos.get(decodeURIComponent(u.pathname.slice('/rt/files/'.length))))
    if (u.pathname === '/rt/api/kernels' && req.method === 'POST') return json({ id: 'k1' })
    if (u.pathname === '/rt/api/kernels/k1' && req.method === 'DELETE') return res.writeHead(204).end()
    res.writeHead(404).end()
  })
  const wss = new WebSocketServer({ server: servidor, path: '/rt/api/kernels/k1/channels' })
  wss.on('connection', (s, req) => {
    tokens.push(req.headers['x-colab-runtime-proxy-token'] as string)
    const sesion = new URL(req.url!, 'http://x').searchParams.get('session_id')
    s.on('message', (d) => {
      const m = JSON.parse(String(d))
      const madre = { msg_id: m.header.msg_id }
      if (m.header.msg_type === 'kernel_info_request') {
        return s.send(JSON.stringify({ header: { msg_type: 'kernel_info_reply' }, parent_header: madre, content: { status: 'ok' }, channel: 'shell' }))
      }
      // Como Colab, a veces en binario.
      const binario = m.content.code.includes('hola')
      const enviar = (msg_type: string, content: object, channel = 'iopub') => {
        // Como el proxy de Colab: si la sesión de la dirección no es la del mensaje, corta al mandar el `execute_reply`.
        if (msg_type === 'execute_reply' && sesion !== m.header.session) return s.terminate()
        const texto = JSON.stringify({ header: { msg_type }, parent_header: madre, content, channel })
        s.send(binario ? Buffer.from(texto) : texto)
      }
      // Ruido de otro pedido: no cuenta.
      s.send(JSON.stringify({ header: { msg_type: 'stream' }, parent_header: { msg_id: 'otro' }, content: { name: 'stdout', text: 'ajeno' } }))
      if (m.content.code.includes('falla')) {
        enviar('stream', { name: 'stdout', text: 'algo salió mal\n' })
        enviar('error', { ename: 'RuntimeError', evalue: 'salió con 1', traceback: [] })
        enviar('execute_reply', { status: 'error' }, 'shell')
      } else {
        enviar('stream', { name: 'stdout', text: 'hola\n' })
        enviar('execute_reply', { status: 'ok' }, 'shell')
      }
      enviar('status', { execution_state: 'idle' })
    })
  })
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r))
  const { port } = servidor.address() as AddressInfo
  writeFileSync(join(carpeta, 'colab.json'), JSON.stringify({ cliente: 'c', secreto: 's', refresh: 'r', acceso: 'acceso', vence: Date.now() + 3600_000 }))
  const antes = { dir: process.env.SLOTH_COLAB_DIR, api: process.env.SLOTH_COLAB_API }
  process.env.SLOTH_COLAB_DIR = carpeta
  process.env.SLOTH_COLAB_API = `http://127.0.0.1:${port}/`
  t.after(() => {
    process.env.SLOTH_COLAB_DIR = antes.dir
    process.env.SLOTH_COLAB_API = antes.api
    wss.close()
    servidor.close()
    rmSync(carpeta, { recursive: true, force: true })
  })
  return { carpeta, archivos, borradas, tokens }
}

test('Colab: pide la máquina, sube en pedazos, baja, corre un comando y la borra', async (t) => {
  const { carpeta, archivos, borradas, tokens } = await colabDeMentira(t)
  const local = join(carpeta, 'grande.bin')
  const datos = Buffer.alloc(20 * 1024 * 1024 + 5, 7)
  writeFileSync(local, datos)
  const salida: string[] = []
  await conColab('l4', async (m: any) => {
    await m.subir(local, 'r/grande.bin')
    await m.bajar('r/grande.bin', join(carpeta, 'vuelta.bin'))
    await m.comando('echo hola', (s: string) => salida.push(s))
  })
  assert.ok(archivos.get('r/grande.bin')!.equals(datos), 'los tres pedazos se juntan')
  assert.ok(readFileSync(join(carpeta, 'vuelta.bin')).equals(datos))
  assert.deepEqual(salida, ['hola\n'])
  assert.deepEqual(borradas, ['r1'])
  assert.ok(tokens.length > 0 && tokens.every((x) => x === 'tok'), 'todo lo de la máquina lleva su token')
})

test('Colab: si el comando falla, dice lo último que escribió y aun así borra la máquina', async (t) => {
  const { borradas } = await colabDeMentira(t)
  await assert.rejects(conColab('L4', (m: any) => m.comando('falla', () => {})), /RuntimeError: salió con 1\nalgo salió mal/)
  assert.deepEqual(borradas, ['r1'])
})

test('Colab: si tu plan no deja la GPU, lo dice sin encender nada', async (t) => {
  const { borradas } = await colabDeMentira(t)
  await assert.rejects(conColab('A100', async () => {}), /no deja pedir A100. Puedes: L4, L4/)
  assert.deepEqual(borradas, [])
})
