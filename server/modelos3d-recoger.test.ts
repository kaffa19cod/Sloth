import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { SessionMeta } from '../shared/types.ts'
import { recolectorModelos3d } from './modelos3d-recoger.ts'

function preparar(t: TestContext, salida = { codigo: 0, salida: 'recogidos: 1' }) {
  const raiz = mkdtempSync(join(tmpdir(), 'recoger-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const video = (id: string, updatedAt: number, mas: Partial<SessionMeta> = {}) => {
    mkdirSync(join(raiz, id, 'src'), { recursive: true })
    writeFileSync(join(raiz, id, 'package.json'), '{}')
    return { id, title: `Video ${id}`, updatedAt, acaboBien: true, running: false, ...mas } as SessionMeta
  }
  const estado = { sesiones: [] as SessionMeta[], ocupada: false, corridos: [] as string[], alCorrer: () => {} }
  const recolector = recolectorModelos3d({
    sesiones: () => estado.sesiones,
    terminado: (m) => (m.id.startsWith('sin-') ? undefined : join(raiz, m.id)),
    ocupada: () => estado.ocupada,
    python: () => 'python',
    biblioteca: join(raiz, 'skills', 'modelos-3d'),
    registro: join(raiz, 'recogidos.json'),
    ejecutar: async (_, args, cwd) => {
      assert.ok(args.includes('recoger'))
      estado.corridos.push(cwd.slice(raiz.length + 1))
      estado.alCorrer()
      return salida
    }
  })
  return { video, estado, recolector }
}

test('recoge cada video terminado una vez, del más nuevo al más viejo, y otra si se le pide algo más', async (t) => {
  const { video, estado, recolector } = preparar(t)
  estado.sesiones = [video('viejo', 1), video('nuevo', 2), video('sin-terminar', 3), video('fallo', 4, { acaboBien: false }), video('trabaja', 5, { running: true })]
  await recolector.ronda()
  assert.deepEqual(estado.corridos, ['nuevo', 'viejo'])
  await recolector.ronda()
  assert.equal(estado.corridos.length, 2)
  estado.sesiones[0].updatedAt = 9
  await recolector.ronda()
  assert.deepEqual(estado.corridos, ['nuevo', 'viejo', 'viejo'])
})

test('espera mientras algún video trabaja, también entre uno y otro', async (t) => {
  const { video, estado, recolector } = preparar(t)
  estado.sesiones = [video('a', 1), video('b', 2)]
  estado.ocupada = true
  await recolector.ronda()
  assert.deepEqual(estado.corridos, [])
  estado.ocupada = false
  estado.alCorrer = () => (estado.ocupada = true)
  await recolector.ronda()
  assert.deepEqual(estado.corridos, ['b'])
})

test('sin los módulos de los videos no lo da por hecho; un error suyo, sí, para no repetirlo siempre', async (t) => {
  const sin = preparar(t, { codigo: 1, salida: 'recoger: faltan los módulos de los videos' })
  sin.estado.sesiones = [sin.video('a', 1)]
  await sin.recolector.ronda()
  await sin.recolector.ronda()
  assert.equal(sin.estado.corridos.length, 2)
  const error = t.mock.method(console, 'error', () => {})
  const mal = preparar(t, { codigo: 1, salida: 'otra cosa' })
  mal.estado.sesiones = [mal.video('a', 1)]
  await mal.recolector.ronda()
  await mal.recolector.ronda()
  assert.equal(mal.estado.corridos.length, 1)
  assert.equal(error.mock.callCount(), 1)
})

test('recoger.mjs deja cada objeto del video en un archivo suelto, sin planos ni efectos, también los de three.js suelto', (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'recoger-mjs-'))
  const enlace = join(raiz, 'prueba', 'node_modules')
  t.after(() => {
    ;(process.platform === 'win32' ? rmdirSync : unlinkSync)(enlace)
    rmSync(raiz, { recursive: true, force: true })
  })
  const escribir = (ruta: string, texto: string) => {
    mkdirSync(join(raiz, ruta, '..'), { recursive: true })
    writeFileSync(join(raiz, ruta), texto)
  }
  const grua = "export const Grua: React.FC<{t: number}> = ({t}) => <mesh position={[t, 0, 0]} />;\n"
  escribir('skills/mi-estilo/motor/src/vehicles.tsx', `import React from 'react';\n${grua}`)
  escribir('video/src/lib.tsx', "import React from 'react';\nexport const Pieza: React.FC<{c: string}> = ({c}) => <mesh><meshBasicMaterial color={c} /></mesh>;\n")
  // Con CRLF, como los escribe un agente en Windows.
  escribir('video/src/video/cosas.tsx', [
    '// Cosas del video: gallina y demás.',
    "import React from 'react';",
    "import * as THREE from 'three';",
    "import {Pieza} from '../lib';",
    'export type GaP = {t: number; c?: string; p: [number, number, number]; pose: \'echada\' | \'parada\'};',
    '// gallina de rancho, colorada',
    "export const GallinaRoja: React.FC<GaP> = ({t, c = '#c9632e', p, pose}) => {",
    '  return <group position={p} name={pose}><Pieza c={c} /></group>; };',
    "export const COLOR: string = '<b>';",
    'export const Humo: React.FC = () => <Pieza c="#fff" />;',
    'export const Pide: React.FC<{alDar: () => void}> = ({alDar}) => <mesh onClick={alDar} />;',
    grua
  ].join('\r\n'))
  // Como en el estilo PS2: funciones que arman el objeto sobre el grupo que reciben.
  escribir('video/src/lugares.js', [
    "import * as T from 'three';",
    'function caja(p,c,x,y,z){const m=new T.Mesh(new T.BoxGeometry(.1,.1,.1));m.position.set(x,y,z);p.add(m);return m}',
    '// silla de oficina',
    'function silla(p,x,z,ry,color){const g=new T.Group();p.add(g);g.position.set(x,0,z);caja(g,color,0,.4,0);return g}',
    'function cuadro(a,W,H){a.fillRect(0,0,W,H)}',
    "export function montar(lugar,base){silla(lugar,1,2,.3,'#a33');silla(lugar,0,0,0,base)}"
  ].join('\n'))
  escribir('video/src/video/shots1.tsx', "import React from 'react';\nimport * as THREE from 'three';\nexport const Toma: React.FC = () => <mesh />;\n")
  mkdirSync(join(raiz, 'prueba', 'src', 'modelos'), { recursive: true })
  mkdirSync(join(raiz, 'prueba', 'out'))
  symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), enlace, 'junction')
  writeFileSync(join(raiz, 'prueba', 'out', '_recoger.mjs'), readFileSync(new URL('../skills/modelos-3d/scripts/recoger.mjs', import.meta.url)))
  const r = spawnSync(process.execPath, ['out/_recoger.mjs', join(raiz, 'video'), join(raiz, 'skills')], { cwd: join(raiz, 'prueba'), encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const salen = JSON.parse(readFileSync(join(raiz, 'prueba', 'out', 'recogidos.json'), 'utf8')) as { id: string; descripcion: string; codigo: string }[]
  // La grúa también viene en el motor del estilo, y entra igual: lo repetido lo quita `modelos.py`.
  assert.deepEqual(salen.map((s) => s.id), ['silla', 'gallina-roja', 'grua'])
  const [silla, { descripcion, codigo }] = salen
  assert.equal(silla.descripcion, 'silla de oficina')
  assert.match(silla.codigo, /^export const Silla\b/m)
  assert.match(silla.codigo, /silla\(g, 0, 0, 0, "#a33"\)/)
  assert.equal(descripcion, 'gallina de rancho, colorada')
  assert.match(codigo, /^export const GallinaRoja\b/m)
  assert.match(codigo, /^export const Muestra\b/m)
  assert.match(codigo, /<GallinaRoja t=\{t\} p=\{\[0, 0, 0\]\} pose=\{"?'?echada'?"?\} \/>/)
  assert.doesNotMatch(codigo, /from "\.|\r/)
})
