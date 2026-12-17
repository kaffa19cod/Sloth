import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Card } from '../shared/types.ts'
import { ajustesCards } from './ajustes-cards.ts'

const base: Card[] = [{ id: 'low-poly', title: 'Low-Poly', description: '', cwd: '' }]

async function conServidor(datos: string, f: (url: string, cambios: () => number) => Promise<void>) {
  let n = 0
  const a = ajustesCards(datos, () => base, () => n++)
  const srv = createServer((req, res) => void a.api(req, res, new URL(req.url!, 'http://x')).then((ok) => ok || (res.writeHead(404), res.end())))
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
  try {
    await f(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`, () => n)
  } finally {
    srv.close()
  }
  return a
}

test('el nombre y la foto de una card se guardan aparte y sobreviven a un reinicio', async () => {
  const datos = mkdtempSync(join(tmpdir(), 'ajustes-'))
  try {
    await conServidor(datos, async (url, cambios) => {
      const r = await fetch(`${url}/api/cards/low-poly/nombre`, { method: 'POST', body: JSON.stringify({ titulo: '  Mi   pueblo ' }) })
      assert.equal(r.status, 200)
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
      const f = await fetch(`${url}/api/cards/low-poly/foto`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png })
      const { foto } = (await f.json()) as { foto: string }
      assert.match(foto, /^\/api\/fotos-cards\/low-poly-\w+\.png$/)
      assert.deepEqual(new Uint8Array(await (await fetch(url + foto)).arrayBuffer()), png)
      assert.equal(cambios(), 2)
      const mala = await fetch(`${url}/api/cards/low-poly/foto`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })
      assert.equal(mala.status, 415)
      assert.equal((await fetch(`${url}/api/cards/no-existe/nombre`, { method: 'POST', body: '{}' })).status, 404)
    })
    // Otro arranque lee lo guardado.
    const a = ajustesCards(datos, () => base, () => {})
    const [c] = a.aplicar(base)
    assert.equal(c.title, 'Mi pueblo')
    assert.ok(c.foto)
    assert.equal(base[0].title, 'Low-Poly', 'No toca la card de cards.json')

    // Vacío vuelve al nombre de siempre; DELETE quita la foto y su archivo.
    await conServidor(datos, async (url) => {
      await fetch(`${url}/api/cards/low-poly/nombre`, { method: 'POST', body: JSON.stringify({ titulo: '' }) })
      await fetch(`${url}/api/cards/low-poly/foto`, { method: 'DELETE' })
    })
    const [d] = ajustesCards(datos, () => base, () => {}).aplicar(base)
    assert.equal(d.title, 'Low-Poly')
    assert.equal(d.foto, undefined)
    assert.deepEqual(readdirSync(join(datos, 'fotos-cards')), [])
    assert.ok(existsSync(join(datos, 'ajustes-cards.json')))
  } finally {
    rmSync(datos, { recursive: true, force: true })
  }
})

test('archivar un estilo lo marca en su card y desarchivarlo lo quita del archivo', async () => {
  const datos = mkdtempSync(join(tmpdir(), 'ajustes-'))
  try {
    await conServidor(datos, async (url) => {
      assert.equal((await fetch(`${url}/api/cards/low-poly/archivar`, { method: 'POST', body: JSON.stringify({ archivado: true }) })).status, 200)
    })
    assert.equal(ajustesCards(datos, () => base, () => {}).aplicar(base)[0].archivado, true)
    await conServidor(datos, async (url) => {
      await fetch(`${url}/api/cards/low-poly/archivar`, { method: 'POST', body: JSON.stringify({ archivado: false }) })
    })
    assert.equal(ajustesCards(datos, () => base, () => {}).aplicar(base)[0].archivado, undefined)
  } finally {
    rmSync(datos, { recursive: true, force: true })
  }
})
