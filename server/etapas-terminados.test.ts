import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Card, SessionMeta } from '../shared/types.ts'
import { queFalta, terminados } from './etapas.ts'

const carpeta = () => {
  const d = mkdtempSync(join(tmpdir(), 'terminados-'))
  mkdirSync(join(d, 'out'))
  writeFileSync(join(d, 'out', 'final.mp4'), 'x')
  // Un MP4 de hace segundos aún se está escribiendo: este ya acabó.
  const antes = new Date(Date.now() - 60_000)
  utimesSync(join(d, 'out', 'final.mp4'), antes, antes)
  writeFileSync(join(d, 'guion.md'), 'x')
  return d
}
const card = (etapas: Card['etapas']) => ({ id: 'c', title: 'C', etapas }) as Card

test('los videos de la etapa «Video», como siempre', () => {
  const d = carpeta()
  try {
    const c = card([
      { nombre: 'Guion', listo: 'guion.md' },
      { nombre: 'Video', listo: 'out/*.mp4', muestra: 'out/*.mp4' }
    ])
    assert.deepEqual(terminados(c, d).map((a) => a.ruta), ['out/final.mp4'])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

test('un estilo propio sin etapa «Video» usa la última que muestra un MP4', () => {
  const d = carpeta()
  try {
    const c = card([
      { nombre: 'Guion', listo: 'guion.md' },
      { nombre: 'Render final', listo: 'out/*.mp4' }
    ])
    assert.deepEqual(terminados(c, d).map((a) => a.ruta), ['out/final.mp4'])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

test('sin MP4 hecho no hay video', () => {
  const d = mkdtempSync(join(tmpdir(), 'terminados-'))
  try {
    assert.deepEqual(terminados(card([{ nombre: 'Render', listo: 'out/*.mp4' }]), d), [])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

/** Un MP4 mínimo que solo dice cuánto dura (`mvhd`, en segundos), escrito hace un minuto. */
const mp4 = (ruta: string, segundos: number) => {
  const b = Buffer.alloc(36)
  b.writeUInt32BE(36, 0)
  b.write('moov', 4, 'latin1')
  b.writeUInt32BE(28, 8)
  b.write('mvhd', 12, 'latin1')
  b.writeUInt32BE(1, 28)
  b.writeUInt32BE(segundos, 32)
  writeFileSync(ruta, b)
  const antes = new Date(Date.now() - 60_000)
  utimesSync(ruta, antes, antes)
}

test('los clips de prueba que quedan junto al final no son videos', () => {
  const d = mkdtempSync(join(tmpdir(), 'terminados-'))
  try {
    mkdirSync(join(d, 'out'))
    const c = card([{ nombre: 'Video', listo: 'out/!(render*|borrador*|_*).mp4', muestra: 'out/!(render*|borrador*|_*).mp4' }])
    const ver = () => terminados(c, d).map((a) => a.ruta).sort()
    const falta = () => queFalta({ cwd: d } as SessionMeta, c)
    // Antes del render final, por su nombre: ni salen ni dan el video por hecho.
    mp4(join(d, 'out', 'mov-m1.mp4'), 14)
    mp4(join(d, 'out', 'toma-01.mp4'), 15)
    mp4(join(d, 'out', 'mov-b.mp4'), 15)
    assert.deepEqual(ver(), [])
    assert.deepEqual(falta(), ['Video'])
    // Con el final, también los de otro nombre, por lo que duran.
    mp4(join(d, 'out', 'gancho.mp4'), 15)
    mp4(join(d, 'out', 'rojo.mp4'), 95)
    assert.deepEqual(ver(), ['out/rojo.mp4'])
    assert.deepEqual(falta(), [])
    // Otra versión entera y un título que empieza por «prueba» sí son videos.
    mp4(join(d, 'out', 'rojo_v2.mp4'), 92)
    mp4(join(d, 'out', 'prueba-3-secretos.mp4'), 60)
    assert.deepEqual(ver(), ['out/prueba-3-secretos.mp4', 'out/rojo.mp4', 'out/rojo_v2.mp4'])
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

test('un estilo de videos cortos los conserva todos', () => {
  const d = mkdtempSync(join(tmpdir(), 'terminados-'))
  try {
    mkdirSync(join(d, 'out'))
    mp4(join(d, 'out', 'a.mp4'), 12)
    mp4(join(d, 'out', 'b.mp4'), 18)
    assert.equal(terminados(card([{ nombre: 'Video', listo: 'out/*.mp4', muestra: 'out/*.mp4' }]), d).length, 2)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
