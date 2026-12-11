import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { instalarZip, leerZip, skillDeMds, skillDeZip, ZipMalo } from './estilos-zip.ts'

/** Un zip como los del sistema: cada archivo con su cabecera local y el directorio central al final. */
function zip(archivos: Record<string, string>, comprimir = true): Buffer {
  const locales: Buffer[] = []
  const central: Buffer[] = []
  let desde = 0
  for (const [ruta, texto] of Object.entries(archivos)) {
    const nombre = Buffer.from(ruta, 'utf8')
    const crudo = Buffer.from(texto, 'utf8')
    const datos = comprimir ? deflateRawSync(crudo) : crudo
    const l = Buffer.alloc(30)
    l.writeUInt32LE(0x04034b50, 0)
    l.writeUInt16LE(0x800, 6)
    l.writeUInt16LE(comprimir ? 8 : 0, 8)
    l.writeUInt32LE(datos.length, 18)
    l.writeUInt32LE(crudo.length, 22)
    l.writeUInt16LE(nombre.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(0x800, 8)
    c.writeUInt16LE(comprimir ? 8 : 0, 10)
    c.writeUInt32LE(datos.length, 20)
    c.writeUInt32LE(crudo.length, 24)
    c.writeUInt16LE(nombre.length, 28)
    c.writeUInt32LE(desde, 42)
    locales.push(l, nombre, datos)
    central.push(c, nombre)
    desde += 30 + nombre.length + datos.length
  }
  const dir = Buffer.concat(central)
  const fin = Buffer.alloc(22)
  fin.writeUInt32LE(0x06054b50, 0)
  fin.writeUInt16LE(Object.keys(archivos).length, 8)
  fin.writeUInt16LE(Object.keys(archivos).length, 10)
  fin.writeUInt32LE(dir.length, 12)
  fin.writeUInt32LE(desde, 16)
  return Buffer.concat([...locales, dir, fin])
}

test('lee un zip guardado o comprimido, sin la basura del Mac ni lo que se rehace', () => {
  for (const comprimir of [true, false]) {
    const a = leerZip(zip({ 'kit/SKILL.md': 'hola', 'kit/__MACOSX/x': 'y', 'kit/node_modules/a.js': 'z', 'kit/.DS_Store': '' }, comprimir))
    assert.deepEqual([...a.keys()], ['kit/SKILL.md'])
    assert.equal(a.get('kit/SKILL.md')!.toString(), 'hola')
  }
})

test('no deja rutas que salgan del zip', () => {
  assert.throws(() => leerZip(zip({ '../fuera.py': 'x' })), ZipMalo)
  assert.throws(() => leerZip(zip({ 'C:/fuera.py': 'x' })), ZipMalo)
})

test('una skill con su SKILL.md toma su nombre y su descripción; quita la carpeta de arriba', () => {
  const s = skillDeZip(zip({ 'Low Poly/SKILL.md': '---\nname: low-poly-3d\ndescription: Videos low poly.\n---\n# x', 'Low Poly/scripts/hacer.py': 'print()' }), 'Low Poly.zip')
  assert.equal(s.id, 'low-poly-3d')
  assert.equal(s.descripcion, 'Videos low poly.')
  assert.deepEqual([...s.archivos.keys()].sort(), ['SKILL.md', 'scripts/hacer.py'])
  assert.deepEqual(s.programas, ['scripts/hacer.py'])
  assert.equal(s.conSkillNuevo, false)
})

test('un kit con CLAUDE.md entra entero con un SKILL.md que manda a sus instrucciones', () => {
  const s = skillDeZip(zip({ 'CLAUDE.md': 'reglas', 'engine/a.py': '', '.claude/skills/ricks/SKILL.md': '---\nname: ricks\n---' }), 'Ricks Clips Kit.zip')
  assert.equal(s.id, 'ricks-clips-kit')
  assert.equal(s.conSkillNuevo, true)
  assert.match(s.archivos.get('SKILL.md')!.toString(), /\[CLAUDE\.md\]\(CLAUDE\.md\)/)
  assert.throws(() => skillDeZip(zip({ 'a.txt': 'x' }), 'nada.zip'), /SKILL\.md/)
})

test('unos .md sueltos son un estilo de solo reglas, con el nombre del primero', () => {
  const s = skillDeMds([{ nombre: 'estilo25.md', texto: '# Estilo 25' }, { nombre: 'reglas generales.md', texto: '# Reglas' }])
  assert.equal(s.id, 'estilo25')
  assert.equal(s.soloMds, true)
  assert.match(s.archivos.get('SKILL.md')!.toString(), /reglas generales/)
  assert.throws(() => skillDeMds([{ nombre: 'x.py', texto: '' }]), ZipMalo)
})

test('instala en skills/<id> con su card; un kit trabaja en su carpeta, unos .md no; no pisa otro', () => {
  const app = mkdtempSync(join(tmpdir(), 'fabrica-zip-'))
  try {
    const tusCards = join(app, 'data', 'tus-cards.json')
    const r = instalarZip({ zip: zip({ 'CLAUDE.md': 'x' }), nombre: 'mi-kit.zip', app, tusCards, cards: [], lafabrica: '0.5.4' })
    assert.equal(r.zip, true)
    assert.ok(existsSync(join(app, 'skills', 'mi-kit', 'CLAUDE.md')))
    instalarZip({ mds: [{ nombre: 'estilo25.md', texto: '# 25' }], nombre: 'estilo25.md', app, tusCards, cards: [], lafabrica: '0.5.4' })
    const cards = JSON.parse(readFileSync(tusCards, 'utf8'))
    assert.equal(cards[0].cwd, '{app}/skills/mi-kit')
    assert.equal(cards[0].origen.zip, 'mi-kit.zip')
    assert.equal(cards[1].cwd, undefined)
    const otra = instalarZip({ zip: zip({ 'SKILL.md': '---\nname: mi-kit\n---' }), nombre: 'mi-kit.zip', app, tusCards, cards: [], lafabrica: '0.5.4' })
    assert.equal(otra.id, 'mi-kit-2')
    assert.equal(otra.renombrado, 'mi-kit')
    assert.match(readFileSync(join(app, 'skills', 'mi-kit-2', 'SKILL.md'), 'utf8'), /name: mi-kit-2/)
  } finally {
    rmSync(app, { recursive: true, force: true })
  }
})
