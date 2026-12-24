import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AvanceCorto, Card, SessionMeta } from '../../shared/types.ts'
import { repartir } from './reparto.ts'

const DIA = 86400_000
const ahora = 100 * DIA
const cards = [{ id: 'video', etapas: [{ nombre: 'Guion', listo: 'guion.md', fase: 'guion' }] }, { id: 'chat' }] as unknown as Card[]
const hilo = (id: string, mas: Partial<SessionMeta> = {}) => ({ id, cardId: 'video', title: id, updatedAt: ahora, running: false, ...mas }) as SessionMeta
const espera = { hechas: 1, total: 3, fase: 'sonido', espera: true } as AvanceCorto
const ids = (l: SessionMeta[]) => l.map((s) => s.id)

test('la mesa reparte los videos entre los que te esperan, los que se hacen y los que esperan turno', () => {
  const hilos = [
    hilo('voz'),
    hilo('trabaja', { running: true }),
    hilo('fondo', { background: ['render'] }),
    hilo('cola', { pendiente: { text: 'x' } }),
    hilo('visto'),
    hilo('sin-ver'),
    hilo('archivado', { archived: true }),
    hilo('un-chat', { cardId: 'chat', running: true })
  ]
  const r = repartir(hilos, cards, { voz: espera, trabaja: espera, archivado: espera }, (s) => s.id === 'sin-ver', ahora)
  assert.deepEqual(ids(r.esperan), ['voz', 'sin-ver'])
  assert.deepEqual(ids(r.haciendo), ['trabaja', 'fondo'])
  assert.deepEqual(ids(r.cola), ['cola'])
  assert.deepEqual(ids(r.todos), ['voz', 'trabaja', 'fondo', 'cola', 'visto', 'sin-ver', 'un-chat'])
})

test('uno que te espera desde hace semanas ya no sale en la mesa, pero sigue en «Todos»', () => {
  const r = repartir([hilo('viejo', { updatedAt: ahora - 15 * DIA })], cards, { viejo: espera }, () => false, ahora)
  assert.deepEqual(ids(r.esperan), [])
  assert.deepEqual(ids(r.todos), ['viejo'])
})
