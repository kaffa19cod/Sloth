// El render según esta computadora, y lo que tarda aquí, para Opciones → Tu equipo de La Fábrica (server/equipo.ts) y para
// decir cuánto falta. Lo medido va en `equipo.json`, junto a los modelos (%APPDATA%/youtube), el mismo archivo donde la
// voz apunta lo suyo (python/procesos/medidas.py de La Fábrica):
//
//   const equipo = require(path.join(process.env.FABRICA_SKILLS || path.join(os.homedir(), ".claude", "skills"), "video-base", "scripts", "equipo.cjs"));
//   await equipo.tarjeta3D(navegador, desde)  // con qué dibuja el 3D el Chrome de Remotion; avisa si es por software
//   equipo.estimado(cuadros)             // «unos 12 min» para tantos cuadros a tamaño completo, si ya se midió
//   equipo.anotarRender(cuadros, segundos)   // solo el render final, a tamaño completo
//   equipo.falta(parte, desde)           // «unos 4 min», de lo que lleva (0 a 1) desde `desde` (Date.now())
//   const sitio = await equipo.hacerSitio()  // antes de abrir Chrome: suelta la voz de la tarjeta; `sitio.fin()` al acabar
//   await equipo.abrirNavegadores(openBrowser, opciones, 4)  // varios Chrome que Remotion usa como uno: va más rápido
//   equipo.cederPaso()                   // con Chrome abierto: que el escritorio vaya antes que el render
//
//   node equipo.cjs con <comando> [...]  // las dos cosas alrededor de un comando que abre su propio Chrome (`npx remotion`)
//
// Los cuadros por segundo se promedian con los de antes: un render con la máquina ocupada no lo mueve todo.
const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const APPDATA = process.env.APPDATA || (process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support") : path.join(os.homedir(), ".config"));
const EQUIPO = path.join(APPDATA, "youtube", "equipo.json");

const tiempo = (s) => (s < 90 ? `unos ${Math.max(5, Math.round(s / 5) * 5)} s` : `unos ${Math.round(s / 60)} min`);

function leer() {
  try {
    return JSON.parse(fs.readFileSync(EQUIPO, "utf8"));
  } catch {
    return {};
  }
}

function guardar(cambio) {
  try {
    const d = leer();
    d.render = { ...d.render, ...cambio };
    fs.mkdirSync(path.dirname(EQUIPO), { recursive: true });
    const temporal = `${EQUIPO}.${process.pid}.tmp`;
    fs.writeFileSync(temporal, JSON.stringify(d, null, 1));
    fs.renameSync(temporal, EQUIPO);
  } catch {}
}

function anotarRender(cuadros, segundos) {
  if (cuadros < 60 || segundos <= 0) return;
  const antes = leer().render?.final?.cuadros;
  const ahora = cuadros / segundos;
  guardar({ final: { cuadros: Math.round((antes ? (antes + ahora) / 2 : ahora) * 100) / 100, fecha: new Date().toISOString().slice(0, 10) } });
}

/** «unos 12 min» para `cuadros` del render final, de lo medido aquí; "" si aún no se midió. */
function estimado(cuadros) {
  const medido = leer().render?.final?.cuadros;
  return medido ? tiempo(cuadros / medido) : "";
}

/**
 * Con qué dibuja el 3D el Chrome de Remotion (`navegador`, de openBrowser), del renderizador de WebGL. Si es por software
 * (SwiftShader: una tarjeta que Chrome no puede usar, un escritorio remoto), lo avisa: en el banco del 27 de octubre fue
 * un cuadro por segundo contra 9 con la tarjeta, y un video de 10 min serían horas. Lo apunta para Tu equipo.
 * `desde` es el `createRequire` del proyecto, para usar su @remotion/renderer.
 */
async function tarjeta3D(navegador, desde) {
  try {
    const dist = path.dirname(desde.resolve("@remotion/renderer"));
    // Por su ruta: no lo exporta. Si una versión de Remotion los mueve, el catch de abajo lo deja pasar sin aviso.
    const { getPageAndCleanupFn } = desde(path.join(dist, "get-browser-instance.js"));
    const { puppeteerEvaluateWithCatch } = desde(path.join(dist, "puppeteer-evaluate.js"));
    const { page, cleanupPage } = await getPageAndCleanupFn({
      passedInInstance: navegador, browserExecutable: null, chromiumOptions: {}, forceDeviceScaleFactor: undefined, indent: false,
      logLevel: "error", onBrowserDownload: () => ({ version: null, onProgress: () => {} }), chromeMode: "headless-shell",
      pageIndex: 0, onBrowserLog: null, onLog: () => {},
    });
    const { value } = await puppeteerEvaluateWithCatch({
      pageFunction: () => {
        const gl = document.createElement("canvas").getContext("webgl2");
        if (!gl) return "";
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      },
      frame: null, args: [], page, timeoutInMilliseconds: 20000,
    });
    await cleanupPage();
    const software = !value || /swiftshader|llvmpipe|software/i.test(value);
    guardar({ tarjeta: { nombre: value || "sin WebGL", software, fecha: new Date().toISOString().slice(0, 10) } });
    if (software)
      console.log("⚠ El 3D se está dibujando sin la tarjeta de video (por software): este render va a ir muy lento. " +
        "Dile al usuario cuánto falta (lo de abajo) y que, si su computadora tiene tarjeta, actualice su controlador.");
    return { nombre: value, software };
  } catch {
    return null;
  }
}

/** La memoria de la tarjeta NVIDIA en MB, `[toda, libre]`, o ceros si no hay. */
const memoriaTarjeta = () =>
  new Promise((listo) =>
    execFile("nvidia-smi", ["--query-gpu=memory.total,memory.free", "--format=csv,noheader,nounits"], { windowsHide: true, timeout: 10_000 }, (e, s) => {
      const [toda, libre] = e ? [] : s.split("\n")[0].split(",").map(Number);
      listo([toda || 0, libre || 0]);
    }));

/** Cierra la voz viva (voz_viva.py), si está. Si transcribe para otro video, acaba primero: no se la espera. */
function soltarVoz() {
  let puerto;
  try {
    puerto = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), "lafabrica-voz.json"), "utf8")).puerto;
  } catch {
    return Promise.resolve();
  }
  return new Promise((listo) => {
    const conexion = net.connect(puerto, "127.0.0.1");
    const fin = () => (clearTimeout(reloj), conexion.destroy(), listo());
    const reloj = setTimeout(fin, 5000);
    conexion.once("connect", () => conexion.write('{"salir": true}\n'));
    for (const e of ["data", "error", "close"]) conexion.once(e, fin);
  });
}

/**
 * Antes de abrir Chrome: baja la prioridad de este proceso, que heredan Chrome y FFmpeg, y en una tarjeta de menos de 12 GB
 * cierra la voz viva. Con las dos cosas en una de 8 GB, la tarjeta se llenaba y Windows pasaba memoria de un lado a otro
 * sin parar: se trababa toda la computadora (16 dic 2026). Mientras dura, `lafabrica-render/<pid>` de %TEMP% le dice a
 * `calentar_voz` (lafabrica.py) que no la cargue otra vez. Devuelve `fin`, que se llama al acabar, y
 * `pestanas`: las que conviene abrir si el video es 3D (sin valor, las de Remotion): de 2 a 4, una por cada GB libre de la
 * tarjeta dejando 1,5 para lo demás. En una RTX 4060 de 8 GB, 300 cuadros del estilo 25 salieron a 7 por segundo con 6
 * pestañas y la tarjeta llena, y a 15 con 4.
 */
async function hacerSitio() {
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {}
  const [memoria] = await memoriaTarjeta();
  if (!memoria || memoria >= 12_000) return { fin: () => {} };
  const aviso = path.join(os.tmpdir(), "lafabrica-render", String(process.pid));
  const avisar = () => {
    try {
      fs.mkdirSync(path.dirname(aviso), { recursive: true });
      fs.writeFileSync(aviso, "");
    } catch {}
  };
  avisar();
  const reloj = setInterval(avisar, 30_000);
  reloj.unref();
  const fin = () => {
    clearInterval(reloj);
    fs.rmSync(aviso, { force: true });
  };
  process.once("exit", fin);
  await soltarVoz();
  const [, libre] = await memoriaTarjeta();
  const caben = Math.min(4, Math.max(2, Math.floor((libre - 1500) / 1000)));
  return { fin, pestanas: Math.min(caben, Math.max(1, Math.floor(os.cpus().length / 2))) };
}

/**
 * `n` Chrome (hasta 4) que Remotion usa como si fueran uno: cada pestaña va en el suyo. Las de un mismo Chrome dibujan por
 * un solo proceso de la tarjeta y se esperan entre sí, y Chrome solo tiene una al frente. Con las mismas 4 pestañas, 600
 * cuadros del estilo 25 fueron de 19 a 25 por segundo, y la imagen es la misma.
 */
async function abrirNavegadores(openBrowser, opciones, n) {
  const todos = await Promise.all(Array.from({ length: Math.min(4, Math.max(1, n)) }, () => openBrowser("chrome", opciones)));
  if (todos.length === 1) return todos[0];
  const propio = {
    newPage: (o) => todos[(o?.pageIndex ?? 0) % todos.length].newPage(o),
    pages: async () => (await Promise.all(todos.map((c) => c.pages()))).flat(),
    close: (o) => Promise.all(todos.map((c) => c.close(o))),
  };
  return new Proxy(todos[0], {
    get: (uno, k) => propio[k] ?? (typeof uno[k] === "function" ? uno[k].bind(uno) : uno[k]),
  });
}

/** Con Chrome ya abierto: en Windows su proceso de la tarjeta se sube solo la prioridad, y ceder.ps1 se la baja. */
function cederPaso() {
  if (process.platform !== "win32") return Promise.resolve();
  const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "ceder.ps1"), "-Padre", String(process.pid)];
  return new Promise((listo) => execFile("powershell", args, { windowsHide: true, timeout: 30_000 }, () => listo()));
}

const falta = (parte, desde) => tiempo(((Date.now() - desde) / 1000) * ((1 - parte) / Math.max(parte, 0.01)));

module.exports = { abrirNavegadores, anotarRender, cederPaso, estimado, falta, hacerSitio, tarjeta3D, tiempo };

if (require.main === module) {
  const [orden, ...comando] = process.argv.slice(2);
  if (orden !== "con" || !comando.length) {
    console.error("Uso: node equipo.cjs con <comando> [argumentos]");
    process.exit(1);
  }
  (async () => {
    const sitio = await hacerSitio();
    const p = spawn(comando.join(" "), { stdio: "inherit", shell: true });
    // Su Chrome abre a los pocos segundos, tras empaquetar: se mira unas cuantas veces.
    const relojes = [10, 30, 60].map((s) => setTimeout(cederPaso, s * 1000).unref());
    p.on("error", (e) => (console.error(e.message), process.exit(1)));
    p.on("exit", (codigo) => {
      relojes.forEach(clearTimeout);
      sitio.fin();
      process.exit(codigo ?? 1);
    });
  })();
}
