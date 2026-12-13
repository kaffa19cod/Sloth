import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { Card } from '../shared/types.ts'
import { canales, copiarA } from './canales.ts'
import { pantallaPublicar } from './publicar.ts'
import type { Sessions } from './sessions.ts'

/** Una petición de mentira a `api`, y lo que contestó. */
async function pedir(pantalla: ReturnType<typeof pantallaPublicar>, metodo: string, ruta: string, cuerpo?: unknown) {
  const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), { method: metodo, headers: {} }) as unknown as IncomingMessage
  let status = 0
  let texto = ''
  const res = { writeHead: (s: number) => ((status = s), res), setHeader() {}, end: (t?: string) => void (texto = t ?? '') } as unknown as ServerResponse
  await pantalla.api(req, res, new URL(ruta, 'http://x'))
  return { status, datos: texto ? JSON.parse(texto) : undefined }
}

test('«Ya lo programé a mano» se guarda por la huella del video y se deshace', async () => {
  const app = mkdtempSync(join(tmpdir(), 'publicar-'))
  const trabajo = join(app, 'trabajo')
  mkdirSync(join(trabajo, 'v1', 'out'), { recursive: true })
  const video = join(trabajo, 'v1', 'out', 'final.mp4')
  writeFileSync(video, 'video')
  utimesSync(video, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
  const card = { id: 'c', title: 'C', cwd: trabajo, etapas: [{ nombre: 'Video', listo: 'out/final.mp4', muestra: 'out/final.mp4' }] } as unknown as Card
  const sessions = { list: () => [], meta: () => undefined } as unknown as Sessions
  const pantalla = pantallaPublicar(app, sessions, () => [card], canales(app))
  const q = `ruta=${encodeURIComponent(video)}`

  assert.deepEqual((await pedir(pantalla, 'GET', `/api/publicar?${q}`)).datos, {})
  const marcado = await pedir(pantalla, 'POST', '/api/publicar/a-mano', { ruta: video, si: true })
  assert.equal(marcado.status, 200)
  assert.ok(marcado.datos.aMano > 0)
  assert.ok(pantalla.aMano(video))
  // Otra pantalla (tras reiniciar) lo lee de `data/publicar.json`.
  assert.ok(pantallaPublicar(app, sessions, () => [card], canales(app)).aMano(video))
  await pedir(pantalla, 'POST', '/api/publicar/a-mano', { ruta: video, si: false })
  assert.equal(pantalla.aMano(video), undefined)
  assert.equal((await pedir(pantalla, 'GET', `/api/publicar?ruta=nada`)).status, 404)
})

test('sin portada, la miniatura es el primer cuadro del video', { skip: !hayFfmpeg() && 'sin FFmpeg' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'publicar-'))
  const video = join(dir, 'v.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=d=1:s=180x320', '-pix_fmt', 'yuv420p', video])
  await copiarA(join(dir, 'entrega'), [video], dir)
  assert.ok(existsSync(join(dir, 'entrega', 'miniatura.jpg')))
})

function hayFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}
