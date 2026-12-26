import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { agrupar, lugarDe } from './categorias.ts'

const cards = (JSON.parse(readFileSync(new URL('../../cards.json', import.meta.url), 'utf8')) as { id: string; title: string; description: string; etapas?: unknown[] }[]).filter((c) => c.id !== 'nuevo-estilo' && c.etapas?.length)

test('los estilos que trae La Fábrica caen en su grupo', () => {
  const de = Object.fromEntries(cards.map((c) => [c.id, Object.values(lugarDe(c)).join(' / ')]))
  assert.equal(de['video-low-poly'], '3d / Explicar y divulgar')
  assert.equal(de['frutinovela'], '3d / Historias y comedia')
  assert.equal(de['motion-graphics'], '2d / Gráficos animados')
  assert.equal(de['video-documental'], 'real / Noticias y documental')
  assert.equal(de['reel-collage'], 'real / Comedia')
  assert.ok(!Object.values(de).some((x) => x.startsWith('otros')), JSON.stringify(de))
})

test('agrupar no pierde ninguno, respeta lo que cambiaste y admite subcategorías tuyas', () => {
  const g = agrupar(cards, { 'motion-graphics': { grupo: '3d', sub: 'Mis favoritos' }, frutinovela: { grupo: 'nada' as '3d', sub: 'x' } })
  assert.equal(g.reduce((n, x) => n + x.total, 0), cards.length)
  assert.deepEqual(g.find((x) => x.id === '3d')?.subs.at(-1), { nombre: 'Mis favoritos', cards: cards.filter((c) => c.id === 'motion-graphics') })
  assert.ok(g.find((x) => x.id === '3d')?.subs.some((s) => s.cards.some((c) => c.id === 'frutinovela')))
  assert.deepEqual(lugarDe({ id: 'x', title: 'Mi estilo', description: 'Algo' }), { grupo: 'otros', sub: 'Sin clasificar' })
})
