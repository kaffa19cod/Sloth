import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { clonarZaib, hablarZaib, lista, planZaib, vocesZaib } from './voz/zaib.ts'

const json = (d: unknown) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } })

test('lee la lista suelta o dentro de voices o data', () => {
  assert.equal(lista([{ id: 'a' }]).length, 1)
  assert.equal(lista({ voices: [{ id: 'a' }, { id: 'b' }] }).length, 2)
  assert.equal(lista({ data: { voices: [{ id: 'a' }] } }).length, 1)
  assert.deepEqual(lista({ ok: true }), [])
})

test('las tuyas primero, luego las de español, sin repetir', async () => {
  const pedidas: string[] = []
  const voces = await vocesZaib(async (ruta) => {
    pedidas.push(ruta)
    if (ruta === '/clones') return json({ clones: [{ voice_id: 'clone_1', voice_name: 'Mi voz' }] })
    if (ruta.startsWith('/history')) return json({ history: [{ voice_id: 'elevenlabs_z', voice_name: 'Narrador' }, { voice_id: 'elevenlabs_z' }, { voice_id: 'clone_1' }] })
    if (ruta === '/voices?provider=elevenlabs&limit=1000') return json([{ voice_id: 'elevenlabs_x', name: 'Jack', language: 'English', gender: 'Male', preview_url: 'https://x/m.mp3' }, { voice_id: 'clone_1', name: 'Mi voz' }])
    if (ruta === '/voices?provider=minimax&limit=1000') return json({ voices: [{ id: 'minimax_y', name: 'Lucía', language: 'Spanish' }] })
    throw new Error('sin ese proveedor')
  })
  assert.equal(pedidas[0], '/clones')
  assert.deepEqual(voces.map((v) => [v.id, v.propia]), [['clone_1', true], ['elevenlabs_z', false], ['minimax_y', false], ['elevenlabs_x', false]])
  assert.deepEqual([voces[1].nombre, voces[1].de], ['Narrador', 'usadas'])
  assert.equal(voces[3].muestra, 'https://x/m.mp3')
  assert.match(voces[3].descripcion, /Male, English, elevenlabs/)
})

test('una llave mala falla al leer tus voces', async () => {
  await assert.rejects(vocesZaib(async () => { throw new Error('ZaibTTS no aceptó la solicitud') }), /no aceptó/)
})

test('espera la tarea hasta su audio_url y lo pasa a PCM', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zaib-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.5', '-ac', '1', join(dir, 'a.mp3')])
  const mp3 = readFileSync(join(dir, 'a.mp3'))
  const original = globalThis.fetch
  globalThis.fetch = (async () => new Response(mp3)) as typeof fetch
  t.after(() => (globalThis.fetch = original))
  const pedidos: unknown[] = []
  let vueltas = 0
  const r = await hablarZaib(async (ruta, datos) => {
    pedidos.push([ruta, datos?.json])
    if (ruta === '/text-to-speech') return json({ task_id: 't1', poll_url: '/api/v1/task/t1' })
    return json(++vueltas < 2 ? { status: 'processing' } : { status: 'completed', audio_url: 'https://cdn/a.mp3' })
  }, 'elevenlabs_x', 'Hola', async () => {})
  assert.deepEqual(pedidos[0], ['/text-to-speech', { text: 'Hola', voice_id: 'elevenlabs_x', speed: 1, with_transcript: false }])
  assert.equal(pedidos.length, 3)
  assert.equal(r.frecuencia, 44_100)
  assert.ok(r.pcm.length > 40_000)
})

test('si su tarea falla, lo dice', async () => {
  await assert.rejects(
    hablarZaib(async (ruta) => json(ruta === '/text-to-speech' ? { task_id: 't1' } : { status: 'failed', error: 'sin créditos' }), 'x', 'Hola', async () => {}),
    /sin créditos/
  )
})

test('clonar manda la grabación y devuelve su clone_', async () => {
  let form: FormData | undefined
  const id = await clonarZaib(async (_, d) => ((form = d?.form), json({ voice_id: 'clone_9', preview_url: 'https://x' })), 'Mi voz', new Blob([new Uint8Array(4)]), 'voz.wav')
  assert.equal(id, 'clone_9')
  assert.equal(form?.get('voice_name'), 'Mi voz')
  assert.ok(form?.get('audio_file'))
})

test('el saldo se ve como créditos', async () => {
  assert.equal((await planZaib(async () => json({ balance: 1500000 }))).nombre, `${(1500000).toLocaleString('es-MX')} créditos`)
})
