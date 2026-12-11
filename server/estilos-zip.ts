import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import type { Card } from '../shared/types.ts'
import { guardar } from './disco.ts'

/**
 * Una skill de fuera, en un .zip: las que comparten los creadores para abrir Claude en su carpeta (un `SKILL.md`, o un kit
 * con su `CLAUDE.md` y sus `.claude/skills`). «Importar» la instala tal cual en `skills/<id>`, con una card sin etapas
 * que trabaja en esa misma carpeta (`cwd`), como la usaría su autor; «Adaptar con Nuevo estilo» la vuelve después un
 * estilo de La Fábrica (skill `crear-estilo`, «Adaptar una skill de fuera»). No es un `.fabrica-estilo`: no tiene
 * manifiesto ni pasa por las reglas de compartir, así que trae lo que traiga, y antes de instalarla se enseña qué scripts
 * lleva (`vistaPrevia`).
 *
 * El zip se lee aquí mismo, sin dependencias: el directorio central y cada archivo guardado o comprimido con deflate.
 */

export const ES_ZIP = (b: Buffer) => b.length > 4 && b.readUInt32LE(0) === 0x04034b50
const MAX_ZIP = 300 * 1024 * 1024
const MAX_ABIERTO = 1024 * 1024 * 1024
const MAX_ARCHIVOS = 20_000
/** Lo que no se instala: lo que se rehace y la basura de los zips del Mac. */
const FUERA = new Set(['node_modules', '__pycache__', '.git', '.venv', '__MACOSX'])
const BASURA = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])
/** Lo que corre en tu computadora cuando el agente usa la skill. */
const PROGRAMAS = /\.(py|sh|ps1|bat|cmd|mjs|cjs|js|exe)$/i
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

export class ZipMalo extends Error {}

/** `id-2`, `id-3`… el primero que no esté `ocupado`. */
export function nombreLibre(id: string, ocupado: (id: string) => boolean): string {
  for (let n = 2; ; n++) {
    const otro = `${id.slice(0, 56)}-${n}`
    if (!ocupado(otro)) return otro
  }
}

/** Los archivos de un zip, con su ruta (con `/`). Sin carpetas, y sin rutas que salgan de él. */
export function leerZip(zip: Buffer): Map<string, Buffer> {
  if (zip.length > MAX_ZIP) throw new ZipMalo('El zip pesa más de 300 MB.')
  // El fin del directorio central: está en los últimos 64 KB (su comentario puede ocupar hasta ahí).
  let fin = -1
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) if (zip.readUInt32LE(i) === 0x06054b50) { fin = i; break }
  if (fin < 0) throw new ZipMalo('Ese archivo no es un zip, o está dañado.')
  const total = zip.readUInt16LE(fin + 10)
  let p = zip.readUInt32LE(fin + 16)
  if (total === 0xffff || p === 0xffffffff) throw new ZipMalo('Ese zip es demasiado grande (ZIP64): vuelve a comprimir la carpeta.')
  if (total > MAX_ARCHIVOS) throw new ZipMalo(`Trae ${total} archivos; se instalan hasta ${MAX_ARCHIVOS}.`)
  const archivos = new Map<string, Buffer>()
  let abierto = 0
  for (let n = 0; n < total; n++) {
    if (p + 46 > zip.length || zip.readUInt32LE(p) !== 0x02014b50) throw new ZipMalo('El zip está dañado.')
    const banderas = zip.readUInt16LE(p + 8)
    const metodo = zip.readUInt16LE(p + 10)
    const comprimido = zip.readUInt32LE(p + 20)
    const tamano = zip.readUInt32LE(p + 24)
    const largoNombre = zip.readUInt16LE(p + 28)
    const extra = zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32)
    const local = zip.readUInt32LE(p + 42)
    const ruta = zip.subarray(p + 46, p + 46 + largoNombre).toString(banderas & 0x800 ? 'utf8' : 'latin1').replace(/\\/g, '/')
    p += 46 + largoNombre + extra
    if (ruta.endsWith('/')) continue
    if (banderas & 1) throw new ZipMalo('El zip tiene contraseña: descomprímelo y vuelve a comprimirlo sin ella.')
    const partes = ruta.split('/')
    if (ruta.startsWith('/') || ruta.includes(':') || partes.some((x) => x === '..' || x === '')) throw new ZipMalo(`El zip trae una ruta que sale de su carpeta: ${ruta.slice(0, 120)}`)
    if (partes.some((x) => FUERA.has(x)) || BASURA.has(partes.at(-1)!) || partes.at(-1)!.startsWith('._')) continue
    abierto += tamano
    if (abierto > MAX_ABIERTO) throw new ZipMalo('Abierto pesa más de 1 GB.')
    if (local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50) throw new ZipMalo('El zip está dañado.')
    const desde = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const datos = zip.subarray(desde, desde + comprimido)
    if (metodo === 0) archivos.set(ruta, datos)
    else if (metodo === 8) archivos.set(ruta, inflateRawSync(datos, { maxOutputLength: Math.max(tamano, 1) }))
    else throw new ZipMalo(`El zip usa una compresión que La Fábrica no abre (${metodo}): vuelve a comprimirlo con la del sistema.`)
  }
  return archivos
}

/** `name` y `description` del frontmatter de un SKILL.md. */
function frontmatter(texto: string): { name?: string; description?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(texto)
  if (!m) return {}
  const campo = (k: string) => new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(m[1])?.[1].trim().replace(/^["']|["']$/g, '')
  return { name: campo('name'), description: campo('description') }
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

const titulo = (id: string) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export interface SkillDeZip {
  id: string
  titulo: string
  descripcion: string
  archivos: Map<string, Buffer>
  /** No traía SKILL.md arriba (un kit con su CLAUDE.md): se le escribe uno que manda a sus instrucciones. */
  conSkillNuevo: boolean
  programas: string[]
  /** Solo unos .md: no es un kit que trabaje en su carpeta, sus videos van donde los de todos tus estilos. */
  soloMds: boolean
}

/**
 * La skill de un zip. Su carpeta es la de arriba (si todo viene dentro de una sola, esa). Si trae `SKILL.md` ahí, es esa;
 * si es un kit (`CLAUDE.md`, `AGENTS.md` o un `SKILL.md` más abajo), entra entero y lleva un `SKILL.md` que lo presenta.
 */
export function skillDeZip(zip: Buffer, nombre: string): SkillDeZip {
  return skillDe(leerZip(zip), nombre)
}

/**
 * Unos `.md` sueltos (la guía de un estilo y sus reglas): una skill hecha solo de instrucciones. Si ninguno es `SKILL.md`,
 * el primero da el nombre y se le escribe uno que manda a todos.
 */
export function skillDeMds(mds: { nombre: string; texto: string }[]): SkillDeZip {
  if (!mds.length) throw new ZipMalo('No llegó ningún .md.')
  const archivos = new Map<string, Buffer>()
  for (const m of mds) {
    const nombre = m.nombre.split(/[\\/]/).pop() ?? ''
    if (!/\.md$/i.test(nombre) || nombre.startsWith('.')) throw new ZipMalo(`${nombre} no es un .md.`)
    archivos.set(nombre, Buffer.from(m.texto, 'utf8'))
  }
  return skillDe(archivos, mds[0].nombre.replace(/\.md$/i, ''), true)
}

function skillDe(archivos: Map<string, Buffer>, nombre: string, soloMds = false): SkillDeZip {
  if (!archivos.size) throw new ZipMalo('El zip está vacío.')
  // Todo dentro de una sola carpeta: esa es la raíz.
  const primeras = new Set([...archivos.keys()].map((r) => (r.includes('/') ? r.split('/')[0] : '')))
  if (primeras.size === 1 && !primeras.has('')) {
    const raiz = [...primeras][0] + '/'
    archivos = new Map([...archivos].map(([r, b]) => [r.slice(raiz.length), b]))
  }
  const rutas = [...archivos.keys()]
  const instrucciones = rutas.find((r) => r === 'SKILL.md') ?? rutas.find((r) => /(^|\/)(SKILL|CLAUDE|AGENTS)\.md$/i.test(r)) ?? (soloMds ? rutas[0] : undefined)
  if (!instrucciones) throw new ZipMalo('El zip no trae una skill: le falta su SKILL.md (o el CLAUDE.md de un kit).')
  const fm = archivos.has('SKILL.md') ? frontmatter(archivos.get('SKILL.md')!.toString('utf8')) : {}
  const id = slug(fm.name ?? '') || slug(nombre.replace(/\.zip$/i, '')) || 'skill-importada'
  if (!ID.test(id)) throw new ZipMalo('No se pudo sacar un nombre válido para la skill.')
  const descripcion = (fm.description ?? '').slice(0, 400) || `Skill importada de ${nombre}.`
  const conSkillNuevo = !archivos.has('SKILL.md')
  if (conSkillNuevo) {
    const guias = (soloMds ? rutas : rutas.filter((r) => /(^|\/)(SKILL|CLAUDE|AGENTS|README)\.md$/i.test(r) && r.split('/').length <= 4)).sort((a, b) => a.split('/').length - b.split('/').length)
    archivos.set(
      'SKILL.md',
      Buffer.from(
        [
          '---',
          `name: ${id}`,
          `description: ${descripcion.replace(/\n/g, ' ')}`,
          '---',
          '',
          `# ${titulo(id)}`,
          '',
          soloMds
            ? 'Un estilo escrito en estas guías: léelas todas antes de empezar y cumple sus reglas (lo que piden y lo que prohíben) en cada video.'
            : `Un kit importado de \`${nombre}\`. Trabajas en su carpeta, como su autor lo pensó: lee primero sus instrucciones y síguelas.`,
          '',
          ...guias.map((g) => `- [${g}](${g.split('/').map(encodeURIComponent).join('/')})`),
          ''
        ].join('\n'),
        'utf8'
      )
    )
  }
  return { id, titulo: titulo(id), descripcion, archivos, conSkillNuevo, soloMds, programas: [...archivos.keys()].filter((r) => PROGRAMAS.test(r)).sort() }
}

/**
 * La instala en `<app>/skills/<id>` con su card en `tusCards`: sin etapas y trabajando en su propia carpeta. No pisa nada:
 * si ya hay un estilo o una skill con ese nombre, lo dice.
 */
export function instalarZip(o: { zip?: Buffer; mds?: { nombre: string; texto: string }[]; nombre: string; app: string; tusCards: string; cards: Card[]; lafabrica: string }) {
  const s = o.mds ? skillDeMds(o.mds) : skillDeZip(o.zip!, o.nombre)
  const skills = join(o.app, 'skills')
  // Si su nombre ya lo usa otro estilo o skill, entra con otro (`-2`, `-3`…), sin pisar nada.
  const ocupado = (id: string) => o.cards.some((c) => c.id === id || c.skill === id) || existsSync(join(skills, id))
  let renombrado: string | undefined
  if (ocupado(s.id)) {
    renombrado = s.id
    s.id = nombreLibre(s.id, ocupado)
    s.titulo = `${s.titulo} (${s.id.slice(s.id.lastIndexOf('-') + 1)})`
    const md = s.archivos.get('SKILL.md')!.toString('utf8')
    s.archivos.set('SKILL.md', Buffer.from(/^---\r?\n[\s\S]*?^name:/m.test(md) ? md.replace(/^name:.*$/m, `name: ${s.id}`) : md, 'utf8'))
  }
  const destino = join(skills, s.id)
  // Se escribe aparte y entra de una vez: una skill a medias no se ve nunca.
  const nuevo = join(skills, `.instalando-${s.id}`)
  rmSync(nuevo, { recursive: true, force: true })
  try {
    for (const [ruta, datos] of s.archivos) {
      const a = join(nuevo, ...ruta.split('/'))
      mkdirSync(dirname(a), { recursive: true })
      writeFileSync(a, datos)
    }
    renameSync(nuevo, destino)
  } catch (e) {
    rmSync(nuevo, { recursive: true, force: true })
    throw new ZipMalo(`No se pudo instalar: ${e instanceof Error ? e.message : e}`)
  }
  const card: Partial<Card> = { id: s.id, title: s.titulo, description: s.descripcion, skill: s.id, icon: 'claqueta', ...(s.soloMds ? {} : { cwd: `{app}/skills/${s.id}` }), origen: { zip: o.nombre, lafabrica: o.lafabrica } }
  const lista = existsSync(o.tusCards) ? (JSON.parse(readFileSync(o.tusCards, 'utf8')) as Partial<Card>[]) : []
  lista.push(card)
  mkdirSync(dirname(o.tusCards), { recursive: true })
  guardar(o.tusCards, JSON.stringify(lista, null, 2) + '\n')
  return { id: s.id, titulo: s.titulo, actualizado: false, adaptar: [], lafabrica: o.lafabrica, zip: true as const, ...(renombrado ? { renombrado } : {}) }
}
