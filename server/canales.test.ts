import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { carpetaDeEntrega, lineaCanal, limpiarCanales, nombreDeCarpeta, vozDeCanal } from '../shared/canales.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { canales } from './canales.ts'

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
