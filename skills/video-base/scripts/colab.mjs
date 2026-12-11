// Lo pesado que no depende del agente (el render de Remotion, y luego la voz y Blender), en el Colab de cada quien, con
// sus unidades de cómputo: enciende una máquina, sube lo que hace falta, corre, baja el resultado y la borra. PRUEBA: para
// medir contra la máquina local antes de meterlo en la app.
//
//   node colab.mjs conectar <cliente.json> --proyecto=<id>   # una vez: tu cliente OAuth «de escritorio» de Google Cloud
//   node colab.mjs estado                                     # tu plan de Colab y las máquinas que puedes pedir
//   node colab.mjs prueba [--gpu=L4]                          # enciende, mide la máquina, sube y baja 50 MB, y la borra
//
// La API de Colab (beta, noviembre de 2026) da la máquina como un servidor de Jupyter (`connectionInfo`: su dirección y
// un token corto que va en `X-Colab-Runtime-Proxy-Token`): archivos con `/api/contents` y `/files`, código con un kernel
// por WebSocket. Gasta del plan de quien se conecta (Google AI Pro, Colab Pro…): cada quien conecta su propio Colab; los
// términos de Colab no dejan dar acceso al tuyo a otros.
//
// Las credenciales van en `colab.json`, en la carpeta de La Fábrica del usuario (`carpetaColab`), no en el repo.
// Sin dependencias: Node 22 o más nuevo (fetch y WebSocket con cabeceras).
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'

const API = 'https://colaboratory.googleapis.com/'
const TOKEN = 'https://oauth2.googleapis.com/token'
const PERMISOS = 'https://www.googleapis.com/auth/colaboratory https://www.googleapis.com/auth/userinfo.email openid'
/** Lo que sube cada pedazo a `/api/contents` (en base64 son 4/3 de esto). */
const PEDAZO = 8 * 1024 * 1024

export const carpetaColab = () =>
  process.env.SLOTH_COLAB_DIR ||
  (process.platform === 'win32' ? join(process.env.APPDATA || homedir(), 'lafabrica') : join(homedir(), '.config', 'lafabrica'))
const archivo = () => join(carpetaColab(), 'colab.json')

export function leerConfig() {
  try {
    return JSON.parse(readFileSync(archivo(), 'utf8'))
  } catch {
    return null
  }
}

function guardarConfig(c) {
  mkdirSync(carpetaColab(), { recursive: true })
  writeFileSync(archivo(), JSON.stringify(c, null, 2), { mode: 0o600 })
}

/** El token de Google con el permiso de Colab, renovado con el refresh token guardado. */
async function acceso(c = leerConfig()) {
  if (!c?.refresh) throw new Error('Colab no está conectado: corre `node colab.mjs conectar <cliente.json> --proyecto=<id>`.')
  if (c.acceso && c.vence > Date.now() + 60_000) return c.acceso
  const r = await fetch(TOKEN, {
    method: 'POST',
    body: new URLSearchParams({ client_id: c.cliente, client_secret: c.secreto, refresh_token: c.refresh, grant_type: 'refresh_token' })
  })
  const j = await r.json()
  if (!r.ok) throw new Error(`Google no renovó el permiso de Colab (${j.error ?? r.status}). Vuelve a conectar.`)
  c.acceso = j.access_token
  c.vence = Date.now() + j.expires_in * 1000
  guardarConfig(c)
  return c.acceso
}

/** Un pedido a la API de Colab. `api` se puede cambiar en las pruebas. */
export async function colab(ruta, init = {}, base = process.env.SLOTH_COLAB_API || API) {
  const c = leerConfig()
  const r = await fetch(new URL(ruta, base), {
    ...init,
    headers: {
      authorization: `Bearer ${await acceso(c)}`,
      ...(c?.proyecto ? { 'x-goog-user-project': c.proyecto } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers
    }
  })
  const texto = await r.text()
  const j = texto ? JSON.parse(texto) : {}
  if (!r.ok) throw new Error(`Colab respondió ${r.status} en ${ruta}: ${j.error?.message ?? texto.slice(0, 300)}`)
  return j
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms))
/** Con `SLOTH_COLAB_RASTRO=1`, cada paso con la máquina, para ver dónde se atora. */
const rastro = (t) => process.env.SLOTH_COLAB_RASTRO && console.error(`[colab] ${t}`)

/** El primer spec que pide `gpu` («L4», «T4», «A100», o «ninguna» para solo CPU) y que tu plan deja usar. */
export async function elegirSpec(gpu = 'L4') {
  const { runtimeSpecs = [] } = await colab('v1beta/runtimespecs')
  const quiero = gpu.toUpperCase() === 'NINGUNA' ? 'NONE' : gpu.toUpperCase()
  const ok = runtimeSpecs.filter((s) => s.eligible && s.key.accelerator.toUpperCase() === quiero)
  // Con memoria alta si la hay: Chrome de Remotion se come la RAM con muchas pestañas.
  const spec = ok.find((s) => s.key.shape === 'SHAPE_HIGHMEM') ?? ok[0]
  if (!spec) {
    const hay = runtimeSpecs.filter((s) => s.eligible).map((s) => s.key.accelerator).join(', ')
    throw new Error(`Tu plan de Colab no deja pedir ${gpu}. Puedes: ${hay || 'ninguna'}.`)
  }
  return spec.key
}

/** Pide una máquina y espera a que tenga su `connectionInfo`. */
async function encender(spec) {
  const id = `fabrica-${Date.now().toString(36)}`
  let op = await colab(`v1beta/runtimes?runtimeId=${id}&requestId=${randomUUID()}`, { method: 'POST', body: JSON.stringify({ runtimeSpec: spec }) })
  for (let i = 0; !op.done; i++) {
    if (i > 120) throw new Error('Colab tardó más de 4 minutos en dar la máquina.')
    await espera(2000)
    op = await colab(`v1/${op.name}`)
  }
  if (op.error) {
    const razon = op.error.details?.find((d) => d.reason)?.reason
    // Colab limita cuántas máquinas con GPU se piden seguidas: tras varias en pocos minutos dice «assign quota exhausted».
    if (/quota exhausted|NO_RUNTIMES/.test(`${op.error.message} ${razon}`)) {
      throw new Error(`Colab no tiene ahora una máquina ${spec.accelerator} para tu cuenta (${op.error.message}). Espera un rato y vuelve a probar, o pide otra GPU.`)
    }
    throw new Error(`Colab no dio la máquina: ${op.error.message}${razon ? ` (${razon})` : ''}`)
  }
  const nombre = op.response?.name ?? `runtimes/${id}`
  return op.response?.connectionInfo ? op.response : colab(`v1beta/${nombre}`)
}

/**
 * Una máquina de Colab encendida: su servidor de Jupyter. `runtime` es lo que da la API (`name`, `connectionInfo`);
 * `renovar()` vuelve a pedirlo cuando el token está por vencer.
 */
export class Maquina {
  constructor(runtime, renovar = () => colab(`v1beta/${runtime.name}`)) {
    this.runtime = runtime
    this.renovar = renovar
  }

  get nombre() {
    return this.runtime.name
  }

  async cabeceras() {
    const vence = Date.parse(this.runtime.connectionInfo.expireTime ?? '')
    if (vence && vence < Date.now() + 120_000) this.runtime = await this.renovar()
    return { 'X-Colab-Runtime-Proxy-Token': this.runtime.connectionInfo.token }
  }

  url(ruta) {
    const base = this.runtime.connectionInfo.url
    return new URL(ruta, base.endsWith('/') ? base : `${base}/`)
  }

  async pedir(ruta, init = {}) {
    rastro(`${init.method ?? 'GET'} ${ruta}`)
    const r = await fetch(this.url(ruta), { ...init, headers: { ...(await this.cabeceras()), ...init.headers } })
    if (!r.ok) throw new Error(`La máquina respondió ${r.status} en ${ruta}: ${(await r.text()).slice(0, 300)}`)
    return r
  }

  /** Sube un archivo local a `remoto` (relativo a la carpeta de Jupyter, que en Colab es `/`: `content/x` es /content/x), en pedazos. */
  async subir(local, remoto) {
    const tam = statSync(local).size
    const ruta = `api/contents/${remoto.split('/').map(encodeURIComponent).join('/')}`
    let n = 0
    let enviado = 0
    for await (const pedazo of createReadStream(local, { highWaterMark: PEDAZO })) {
      n++
      enviado += pedazo.length
      const ultimo = enviado >= tam
      // Un solo pedazo va sin `chunk`; si son varios, 1, 2, … y el último -1 (así los junta Jupyter).
      const chunk = n === 1 && ultimo ? undefined : ultimo ? -1 : n
      await this.pedir(ruta, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: basename(remoto), path: remoto, type: 'file', format: 'base64', content: pedazo.toString('base64'), chunk })
      })
    }
    if (tam === 0) {
      await this.pedir(ruta, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'file', format: 'text', content: '' }) })
    }
  }

  /** Baja `remoto` a `local` sin pasarlo entero por la memoria (`/files`). */
  async bajar(remoto, local) {
    mkdirSync(dirname(local), { recursive: true })
    const r = await this.pedir(`files/${remoto.split('/').map(encodeURIComponent).join('/')}`)
    await pipeline(Readable.fromWeb(r.body), createWriteStream(local))
  }

  /**
   * Corre código de Python en un kernel nuevo; `alSalir(texto)` recibe lo que va imprimiendo. Falla si el código lanza.
   * Para un programa, `comando()`.
   */
  async correr(codigo, alSalir = (t) => process.stdout.write(t)) {
    const kernel = await (await this.pedir('api/kernels', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"python3"}' })).json()
    rastro(`kernel ${kernel.id} (${kernel.execution_state ?? '?'})`)
    const ws = this.url(`api/kernels/${kernel.id}/channels`)
    ws.protocol = ws.protocol === 'http:' ? 'ws:' : 'wss:'
    const cabeceras = await this.cabeceras()
    // Como el cliente de Google (jupyter-kernel-client): la sesión y el token también en la dirección. La sesión de la
    // dirección tiene que ser la misma que va en cada mensaje: si no, el proxy de Colab corta el WebSocket (1006) al
    // mandar el `execute_reply`, a veces antes del último `status`.
    const sesion = randomUUID()
    ws.searchParams.set('session_id', sesion)
    ws.searchParams.set('token', cabeceras['X-Colab-Runtime-Proxy-Token'])
    const id = randomUUID()
    const listoId = randomUUID()
    const mensaje = (msg_id, msg_type, content) =>
      JSON.stringify({
        header: { msg_id, msg_type, session: sesion, username: 'username', version: '5.3', date: new Date().toISOString() },
        parent_header: {},
        metadata: {},
        content,
        channel: 'shell',
        buffers: []
      })
    try {
      await new Promise((listo, mal) => {
        const s = new WebSocket(ws, { headers: cabeceras })
        // Colab puede mandar los mensajes como binario: sin esto llegan como Blob y no se leen.
        s.binaryType = 'arraybuffer'
        let respuesta = null
        let quieto = false
        let fallo = null
        let reloj
        // Si en 2 minutos no llega nada del kernel (ni una línea), se da por atorado.
        const vigilar = () => {
          clearTimeout(reloj)
          reloj = setTimeout(() => terminar(new Error('El kernel no respondió en 2 minutos.')), Number(process.env.SLOTH_COLAB_ESPERA || 120_000))
        }
        const terminar = (e) => {
          clearTimeout(reloj)
          s.onclose = null
          try { s.close() } catch {}
          e ? mal(e) : listo()
        }
        // Se acaba con el `status: idle` de iopub, que llega al final; el error del código llega antes por iopub (`error`).
        const acabar = () => {
          if (!quieto) return
          const mal = fallo ?? (respuesta && respuesta.status !== 'ok' ? `El kernel terminó con ${respuesta.status}.` : null)
          terminar(mal ? new Error(mal) : null)
        }
        s.onerror = (e) => terminar(new Error(`Se cortó la conexión con el kernel: ${e.message ?? e.error?.message ?? e.type}`))
        s.onclose = (e) => terminar(new Error(`El kernel cerró la conexión antes de acabar (${e.code}${e.reason ? ` ${e.reason}` : ''}).`))
        // Primero un `kernel_info_request`: su respuesta dice que el kernel ya arrancó (al crearlo está en `starting`).
        s.onopen = () => {
          rastro('WebSocket abierto; espero a que el kernel esté listo')
          vigilar()
          s.send(mensaje(listoId, 'kernel_info_request', {}))
        }
        let enviado = false
        const mandarCodigo = () => {
          if (enviado) return
          enviado = true
          rastro('kernel listo; mando el código')
          s.send(mensaje(id, 'execute_request', { code: codigo, silent: false, store_history: false, user_expressions: {}, allow_stdin: false, stop_on_error: true }))
        }
        s.onmessage = (ev) => {
          vigilar()
          let m
          try {
            m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'))
          } catch (e) {
            return rastro(`mensaje que no es JSON (${typeof ev.data}): ${String(ev.data).slice(0, 200)}`)
          }
          const t = m.header?.msg_type ?? m.msg_type
          rastro(`← ${m.channel ?? '?'} ${t}${m.parent_header?.msg_id === id ? '' : ' (de otro pedido)'}`)
          if (t === 'kernel_info_reply' && m.parent_header?.msg_id === listoId) return mandarCodigo()
          if (m.parent_header?.msg_id !== id) return
          if (t === 'stream') alSalir(m.content.text)
          else if (t === 'error') fallo = `${m.content.ename}: ${m.content.evalue}`
          else if (t === 'execute_reply') respuesta = m.content
          else if (t === 'status' && m.content.execution_state === 'idle') quieto = true
          acabar()
        }
      })
    } finally {
      await this.pedir(`api/kernels/${kernel.id}`, { method: 'DELETE' }).catch(() => {})
    }
  }

  /** Corre un comando de la shell en la máquina, enseñando su salida, y falla si sale con error. */
  async comando(linea, alSalir = (t) => process.stdout.write(t)) {
    // Lo último que escribió va en el error, aunque no se haya enseñado.
    let cola = ''
    const guardar = (t) => {
      cola = (cola + t).slice(-3000)
      alSalir(t)
    }
    await this.correr(
      [
        'import subprocess, sys',
        `p = subprocess.Popen(${JSON.stringify(linea)}, shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd="/content")`,
        'for l in p.stdout: print(l, end="", flush=True)',
        'if p.wait(): raise RuntimeError(f"salió con {p.returncode}")'
      ].join('\n'),
      guardar
    ).catch((e) => {
      throw new Error(`${e.message}\n${cola}`)
    })
  }
}

/**
 * Enciende una máquina con `gpu`, le pasa `trabajo(maquina)` y la borra siempre al final, salga bien o mal, para no gastar
 * unidades de más. Dice cuánto tardó en encender.
 */
export async function conColab(gpu, trabajo) {
  const t0 = Date.now()
  const spec = await elegirSpec(gpu)
  console.log(`Colab: pido una máquina ${spec.accelerator} (${spec.shape}).`)
  const runtime = await encender(spec)
  const maquina = new Maquina(runtime)
  console.log(`Colab: ${runtime.name} lista en ${((Date.now() - t0) / 1000).toFixed(0)} s.`)
  const borrar = () => colab(`v1beta/${runtime.name}?allowMissing=true`, { method: 'DELETE' })
  // Con Ctrl+C o al cerrarlo La Fábrica, también se borra.
  const alCortar = () => borrar().finally(() => process.exit(130))
  process.once('SIGINT', alCortar)
  process.once('SIGTERM', alCortar)
  try {
    return await trabajo(maquina)
  } finally {
    process.off('SIGINT', alCortar)
    process.off('SIGTERM', alCortar)
    await borrar().then(
      () => console.log(`Colab: ${runtime.name} borrada (${((Date.now() - t0) / 60000).toFixed(1)} min en total).`),
      (e) => console.error(`Colab: no pude borrar ${runtime.name}; bórrala en colab.research.google.com. ${e.message}`)
    )
  }
}

/** Autorización OAuth de escritorio con PKCE y una dirección local de retorno; guarda el refresh token. */
async function conectar(clienteJson, proyecto) {
  const j = JSON.parse(readFileSync(clienteJson, 'utf8'))
  const cliente = j.installed
  if (!cliente) throw new Error('El JSON debe ser de un cliente OAuth de tipo «Aplicación de escritorio».')
  const verificador = randomBytes(32).toString('base64url')
  const estado = randomBytes(16).toString('hex')
  const codigo = await new Promise((listo, mal) => {
    const servidor = createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1')
      if (u.pathname !== '/') return res.writeHead(404).end()
      const ok = u.searchParams.get('state') === estado && u.searchParams.get('code')
      res.writeHead(ok ? 200 : 400, { 'content-type': 'text/plain; charset=utf-8' }).end(ok ? 'Colab conectado. Ya puedes cerrar esta pestaña.' : 'No se pudo conectar.')
      servidor.close()
      ok ? listo({ code: ok, retorno: `http://127.0.0.1:${servidor.address()?.port ?? puerto}` }) : mal(new Error(u.searchParams.get('error') ?? 'estado incorrecto'))
    })
    let puerto
    servidor.listen(0, '127.0.0.1', () => {
      puerto = servidor.address().port
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      auth.search = new URLSearchParams({
        client_id: cliente.client_id,
        redirect_uri: `http://127.0.0.1:${puerto}`,
        response_type: 'code',
        scope: PERMISOS,
        access_type: 'offline',
        prompt: 'consent',
        state: estado,
        code_challenge: createHash('sha256').update(verificador).digest('base64url'),
        code_challenge_method: 'S256'
      })
      console.log(`Abre esto en el navegador y autoriza con la cuenta de tu Google AI Pro:\n\n${auth}\n`)
      const abrir = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', auth.href.replace(/&/g, '^&')]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [auth.href]]
      spawnSync(abrir[0], abrir[1], { stdio: 'ignore' })
    })
  })
  const r = await fetch(TOKEN, {
    method: 'POST',
    body: new URLSearchParams({ client_id: cliente.client_id, client_secret: cliente.client_secret, code: codigo.code, code_verifier: verificador, redirect_uri: codigo.retorno, grant_type: 'authorization_code' })
  })
  const t = await r.json()
  if (!r.ok || !t.refresh_token) throw new Error(`Google no dio el permiso: ${t.error_description ?? t.error ?? r.status}`)
  guardarConfig({ cliente: cliente.client_id, secreto: cliente.client_secret, proyecto: proyecto || cliente.project_id, refresh: t.refresh_token, acceso: t.access_token, vence: Date.now() + t.expires_in * 1000 })
  console.log(`Colab conectado. Credenciales en ${archivo()}.`)
}

async function estado() {
  const s = await colab('v1beta/subscription')
  console.log(`Plan de Colab: ${s.tier?.replace('SUBSCRIPTION_TIER_', '') ?? '?'}`)
  const { runtimeSpecs = [] } = await colab('v1beta/runtimespecs')
  for (const { key, eligible } of runtimeSpecs) console.log(`  ${eligible ? 'sí' : 'no'}  ${key.accelerator} ${key.variant.replace('VARIANT_', '')} ${key.shape.replace('SHAPE_', '')}`)
  const { runtimes = [] } = await colab('v1beta/runtimes')
  if (runtimes.length) console.log(`Máquinas encendidas ahora (gastan): ${runtimes.map((r) => r.name).join(', ')}`)
}

/** Lo que importa para decidir qué mandar a Colab: núcleos, memoria, GPU, y cuánto tarda subir y bajar 50 MB. */
async function prueba(gpu) {
  await conColab(gpu, async (m) => {
    await m.comando('echo "núcleos: $(nproc)"; free -g | head -2; nvidia-smi --query-gpu=name,memory.total --format=csv,noheader || true; node -v || true; ffmpeg -version | head -1')
    const local = join(tmpdir(), 'colab-prueba.bin')
    writeFileSync(local, randomBytes(50 * 1024 * 1024))
    let t = Date.now()
    await m.subir(local, 'colab-prueba.bin')
    console.log(`Subir 50 MB: ${((Date.now() - t) / 1000).toFixed(1)} s`)
    t = Date.now()
    await m.bajar('colab-prueba.bin', `${local}.vuelta`)
    console.log(`Bajar 50 MB: ${((Date.now() - t) / 1000).toFixed(1)} s`)
    const igual = readFileSync(local).equals(readFileSync(`${local}.vuelta`))
    rmSync(local, { force: true })
    rmSync(`${local}.vuelta`, { force: true })
    if (!igual) throw new Error('Lo que bajó no es lo que subió.')
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [orden, ...resto] = process.argv.slice(2)
  const op = Object.fromEntries(resto.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')))
  const args = resto.filter((a) => !a.startsWith('--'))
  const ordenes = {
    conectar: () => conectar(args[0], op.proyecto),
    estado,
    prueba: () => prueba(op.gpu ?? 'L4')
  }
  if (!ordenes[orden]) {
    console.error('Uso: node colab.mjs conectar <cliente.json> --proyecto=<id> | estado | prueba [--gpu=L4|T4|A100|ninguna]')
    process.exit(1)
  }
  ordenes[orden]().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
}

