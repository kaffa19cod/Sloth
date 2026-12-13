import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { carpetaDeEntrega, lineaCanal, limpiarCanales, nombreDeCarpeta, partesDePublicar, SIN_CANAL, vozDeCanal } from '../shared/canales.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { canales, copiarA } from './canales.ts'

test('el nombre del canal queda como carpeta válida en Windows', () => {
  assert.equal(nombreDeCarpeta('Cerebro: en 70 / s?'), 'Cerebro en 70 s')
  assert.equal(nombreDeCarpeta('con'), 'con_')
  assert.equal(nombreDeCarpeta('Mi canal. '), 'Mi canal')
})

test('la entrega lleva el nombre del video y la fecha', () => {
  assert.equal(carpetaDeEntrega('agujeros-negros', new Date(2026, 11, 3)), 'agujeros-negros-2026-12-03')
})

test('se quedan solo las redes que existen y la voz con id', () => {
  const { canales: [c, d] } = limpiarCanales({ canales: [
    { id: 'a', nombre: ' Uno ', redes: ['youtube', 'myspace', 'tiktok', 'youtube'], voz: { modelo: 'fishaudio', id: ' abc ' } },
    { id: 'a', nombre: 'Dos', redes: [], voz: { modelo: 'otro', id: '' } }
  ] })
  assert.deepEqual(c, { id: 'a', nombre: 'Uno', redes: ['youtube', 'tiktok'], voz: { modelo: 'fishaudio', id: 'abc' } })
  assert.equal(d.id, 'a-2')
  assert.equal(d.voz, undefined)
  assert.equal(vozDeCanal(c), 'zaib:abc')
})

test('la línea Canal: dice sus redes, la carpeta y la guía', () => {
  const l = lineaCanal({ id: 'a', nombre: 'Uno', redes: ['youtube', 'facebook'] }, 'C:\\V\\canales\\Uno\\x-2026-12-03')
  assert.match(l, /^Canal: Uno \(redes: YouTube, Facebook Reels\)\. Al terminar, entrega en C:\\V\\canales\\Uno\\x-2026-12-03 .*video-base\/CANAL\.md/)
})

test('al acabar un turno, el video terminado y su portada van a la entrega', async () => {
  const app = mkdtempSync(join(tmpdir(), 'canales-'))
  const trabajo = join(app, 'trabajo')
  mkdirSync(join(trabajo, 'v1', 'out'), { recursive: true })
  writeFileSync(join(trabajo, 'v1', 'out', 'final.mp4'), 'video')
  writeFileSync(join(trabajo, 'v1', 'portada.png'), 'png')
  const card = { id: 'c', title: 'C', cwd: trabajo, etapas: [{ nombre: 'Video', listo: 'out/final.mp4', muestra: 'out/final.mp4' }] } as unknown as Card
  const entrega = join(app, 'entrega')
  const meta = { id: 's', cardId: 'c', cwd: trabajo, carpeta: 'v1', entrega } as SessionMeta
  // Un MP4 recién escrito aún se considera a medias: se espera a que tenga unos segundos.
  utimesSync(join(trabajo, 'v1', 'out', 'final.mp4'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
  await canales(app).entregar(meta, card)
  assert.deepEqual(readdirSync(entrega).sort(), ['final.mp4', 'miniatura.png'])
})

test('con el título en publicar.md, el MP4 y la carpeta de la entrega se llaman como el video', async () => {
  const app = mkdtempSync(join(tmpdir(), 'canales-'))
  const trabajo = join(app, 'trabajo')
  mkdirSync(join(trabajo, 'v1', 'out'), { recursive: true })
  writeFileSync(join(trabajo, 'v1', 'out', 'haz-este-video.mp4'), 'video')
  utimesSync(join(trabajo, 'v1', 'out', 'haz-este-video.mp4'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
  const card = { id: 'c', title: 'C', cwd: trabajo, etapas: [{ nombre: 'Video', listo: 'out/haz-este-video.mp4', muestra: 'out/haz-este-video.mp4' }] } as unknown as Card
  const canal = join(app, 'canales', 'Uno')
  const pedida = join(canal, 'haz-este-video-con-2026-12-11')
  const meta = { id: 's', cardId: 'c', cwd: trabajo, carpeta: 'v1', entrega: pedida } as SessionMeta
  const mover = (entrega: string, p: string) => Object.assign(meta, { entrega, entregaPedida: p })
  // Sin publicar.md, se queda como está.
  await canales(app).entregar(meta, card, mover)
  assert.deepEqual(readdirSync(pedida), ['haz-este-video.mp4'])
  writeFileSync(join(pedida, 'publicar.md'), '# ¿Por qué mi esposa anda enojada?\n\n## YouTube\n')
  await canales(app).entregar(meta, card, mover)
  const nueva = join(canal, 'Por qué mi esposa anda enojada-2026-12-11')
  assert.equal(meta.entrega, nueva)
  assert.equal(meta.entregaPedida, pedida)
  assert.equal(existsSync(pedida), false)
  assert.deepEqual(readdirSync(nueva).sort(), ['Por qué mi esposa anda enojada.mp4', 'publicar.md'])
  // El agente solo conoce la carpeta de antes: lo que vuelva a dejar ahí pasa a la nueva, también un título nuevo.
  mkdirSync(pedida)
  writeFileSync(join(pedida, 'publicar.md'), '# Mi esposa siempre enojada\n')
  await canales(app).entregar(meta, card, mover)
  const otra = join(canal, 'Mi esposa siempre enojada-2026-12-11')
  assert.equal(meta.entrega, otra)
  assert.equal(existsSync(pedida), false)
  assert.deepEqual(readdirSync(otra).sort(), ['Mi esposa siempre enojada.mp4', 'publicar.md'])
})

test('sin canal, la línea dice «ninguno», las cuatro redes, y la entrega va por estilo', () => {
  const app = mkdtempSync(join(tmpdir(), 'canales-'))
  writeFileSync(join(app, 'x'), '')
  mkdirSync(join(app, 'data'))
  writeFileSync(join(app, 'data', 'canales.json'), JSON.stringify({ canales: [], carpeta: join(app, 'V') }))
  const entrega = canales(app).entregaDe(undefined, 'agujeros', 'Estilo 25')
  assert.ok(entrega.startsWith(join(app, 'V', 'estilos', 'Estilo 25', 'agujeros-')))
  assert.match(lineaCanal(SIN_CANAL, entrega), /^Canal: ninguno \(redes: YouTube, TikTok, Facebook Reels, Instagram\)/)
})

test('publicar.md se parte en el título y, por red, en textos para copiar', () => {
  const md = '# Lo descarrila a propósito\n\n## YouTube\n**Título:** ¿Lo descarriló?\n**Descripción:**\nUna línea.\nOtra línea.\n**Tags:** tren, accidente\n\n## TikTok\n**Descripción:** El gancho #tren #viral\n'
  const p = partesDePublicar(md)
  assert.equal(p.titulo, 'Lo descarrila a propósito')
  assert.deepEqual(p.redes.map((r) => r.red), ['YouTube', 'TikTok'])
  assert.deepEqual(p.redes[0].campos, [
    { nombre: 'Título', texto: '¿Lo descarriló?' },
    { nombre: 'Descripción', texto: 'Una línea.\nOtra línea.' },
    { nombre: 'Tags', texto: 'tren, accidente' }
  ])
  assert.equal(p.redes[1].campos[0].texto, 'El gancho #tren #viral')
})

test('sin portada, la miniatura no se inventa si el video no se puede leer', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'canales-'))
  writeFileSync(join(dir, 'v.mp4'), 'no es video')
  await copiarA(join(dir, 'entrega'), [join(dir, 'v.mp4')], dir)
  assert.deepEqual(readdirSync(join(dir, 'entrega')), ['v.mp4'])
})
