// Renderiza la composición de un proyecto de Remotion (el directorio actual) con un solo Chrome, diciendo cuánto falta, y
// pone el resultado en su sitio aunque el estudio de La Fábrica tenga abierto el de antes. Es el render de los estilos del
// motor (MOTOR.md): lo que cambia de uno a otro es el nombre de su composición.
//
//   node <base>/scripts/render.cjs <salida.mp4> --id=Documental [--muted] [--crf=18] [--x264-preset=veryfast]
//        [--concurrency=8] [--scale=0.5] [--pixel-format=yuv420p] [--color-space=bt709] [--frames=0-299] [--3d]
//        [--antes=<módulo.cjs>] [--props=<json>] [--colab[=L4]]
//
// `--antes`: un módulo que exporta `async ({ serveUrl, raiz, op }) => {}` y corre con el paquete ya hecho, antes de
// dibujar. `--props`: las `inputProps` de la composición.
// `--3d`: antes de dibujar mira con qué dibuja el 3D Chrome y avisa si es por software (`tarjeta3D` de equipo.cjs).
// `--concurrency`: cuántas pestañas dibujan a la vez; sin él, la mitad de los núcleos (lo de Remotion). Con la máquina
// libre, dos tercios rinden más; con otro video renderizando, no.
// `--colab` (o `SLOTH_COLAB=L4` en el entorno): empaqueta aquí y dibuja en el Colab del usuario (colab.mjs), que se
// enciende para este render y se borra al acabar. Vale lo que diga la GPU pedida: `T4`, `L4`, `A100` o `ninguna`. PRUEBA.
// Empaqueta en una carpeta de %TEMP% que se borra al terminar (remotion.cjs). Renderiza a un nombre nuevo y luego lo
// pone en su sitio: Windows no deja reemplazar un archivo que otro tiene abierto.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");

const raiz = process.cwd();
const [salida, ...resto] = process.argv.slice(2);
if (!salida || salida.startsWith("--") || !fs.existsSync(path.join(raiz, "remotion.config.ts"))) {
  console.error("Uso: node render.cjs <salida.mp4> --id=<composición> [opciones], desde la raíz del proyecto.");
  process.exit(1);
}
const op = Object.fromEntries(resto.map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? "1"]; }));
const desde = createRequire(path.join(raiz, "package.json"));
const { empaquetar } = require(path.join(__dirname, "remotion.cjs"));
const equipo = require(path.join(__dirname, "equipo.cjs"));
const { openBrowser, renderMedia, selectComposition } = desde("@remotion/renderer");

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Pone `nuevo` en lugar de `destino`. Si el destino está abierto, lo aparta (`_viejo-…`, que La Fábrica no enseña). */
async function reemplaza(nuevo, destino) {
  const carpeta = path.dirname(destino);
  for (let vuelta = 0; ; vuelta++) {
    try {
      fs.renameSync(nuevo, destino);
      break;
    } catch (e) {
      if (!["EPERM", "EBUSY", "EACCES"].includes(e.code) || vuelta === 20) {
        throw new Error(`No pude poner el render en ${destino} (${e.code}): quedó en ${nuevo}. ¿Lo tiene abierto otro programa?`);
      }
    }
    try {
      if (fs.existsSync(destino)) fs.renameSync(destino, path.join(carpeta, `_viejo-${Date.now()}-${path.basename(destino)}`));
    } catch {}
    await espera(500);
  }
  for (const f of fs.readdirSync(carpeta)) {
    if (!f.startsWith("_viejo-")) continue;
    try {
      fs.unlinkSync(path.join(carpeta, f));
    } catch {}
  }
}

/** El render en Colab: sube el paquete (comprimido) y `colab-render.mjs`, dibuja allá y baja el MP4 a `temporal`. */
async function enColab(gpu, serveUrl, inputProps, temporal) {
  const { conColab } = await import(require("node:url").pathToFileURL(path.join(__dirname, "colab.mjs")).href);
  const version = desde("@remotion/renderer/package.json").version;
  const tgz = path.join(os.tmpdir(), `paquete-colab-${process.pid}.tgz`);
  let t = Date.now();
  // En Windows, el tar de Windows (bsdtar): el de Git Bash, si va antes en el PATH, toma «C:» por una máquina remota.
  const tarWin = process.platform === "win32" && path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
  const tar = require("node:child_process").spawnSync(tarWin && fs.existsSync(tarWin) ? tarWin : "tar", ["-czf", tgz, "-C", serveUrl, "."], { stdio: "inherit" });
  if (tar.status !== 0) throw new Error("No pude comprimir el paquete con tar.");
  const mb = fs.statSync(tgz).size / 1048576;
  console.log(`Paquete comprimido: ${mb.toFixed(0)} MB en ${((Date.now() - t) / 1000).toFixed(0)} s.`);
  const paquetes = "libnss3 libdbus-1-3 libatk1.0-0 libgbm1 libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2";
  const preparar = [
    "set -e",
    // Node 20 o más nuevo; si la máquina no lo trae, el oficial.
    'if ! command -v node >/dev/null || [ "$(node -p \'process.versions.node.split(".")[0]\')" -lt 20 ]; then',
    "  curl -fsSL https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz | tar -xJ -C /opt",
    "  ln -sf /opt/node-v22.12.0-linux-x64/bin/* /usr/local/bin/",
    "fi",
    // Lo que pide el Chrome de Remotion en Linux (libasound2 cambió de nombre en Ubuntu 24.04).
    `apt-get -qq update >/dev/null 2>&1 || true`,
    `apt-get -qq install -y ${paquetes} >/dev/null 2>&1 || true`,
    "apt-get -qq install -y libasound2t64 >/dev/null 2>&1 || apt-get -qq install -y libasound2 >/dev/null 2>&1 || true",
    "mkdir -p /content/r && cd /content/r && [ -f package.json ] || npm init -y >/dev/null",
    `cd /content/r && npm i --no-audit --no-fund --loglevel=error @remotion/renderer@${version}`,
    "echo listo",
  ].join("\n");
  const op2 = {
    paquete: "/content/paquete",
    salida: "/content/salida.mp4",
    id: op.id || "Video",
    inputProps,
    gl: op["colab-gl"] || (gpu.toLowerCase() === "ninguna" ? "swangle" : "angle-egl"),
    muted: Boolean(op.muted),
    scale: op.scale ? Number(op.scale) : undefined,
    crf: op.crf ? Number(op.crf) : undefined,
    x264Preset: op["x264-preset"],
    pixelFormat: op["pixel-format"],
    colorSpace: op["color-space"],
    concurrency: op.concurrency ? Number(op.concurrency) : undefined,
    frameRange: op.frames ? op.frames.split("-").map(Number) : undefined,
  };
  try {
    await conColab(gpu, async (m) => {
      t = Date.now();
      // Preparar la máquina y subir el paquete van a la vez.
      const subir = (async () => {
        // La carpeta de Jupyter en Colab es `/`: las rutas de subir y bajar van con `content/`.
        await m.subir(tgz, "content/paquete.tgz");
        await m.subir(path.join(__dirname, "colab-render.mjs"), "content/colab-render.mjs");
        console.log(`Subido en ${((Date.now() - t) / 1000).toFixed(0)} s (${(mb / ((Date.now() - t) / 1000)).toFixed(1)} MB/s).`);
      })();
      await Promise.all([m.comando(preparar, () => {}).then(() => console.log(`Máquina preparada en ${((Date.now() - t) / 1000).toFixed(0)} s.`)), subir]);
      await m.comando("mkdir -p /content/paquete && tar -xzf /content/paquete.tgz -C /content/paquete");
      t = Date.now();
      await m.comando(`cd /content/r && node /content/colab-render.mjs ${shell(JSON.stringify(op2))}`);
      t = Date.now();
      await m.bajar("content/salida.mp4", temporal);
      console.log(`MP4 bajado en ${((Date.now() - t) / 1000).toFixed(0)} s.`);
    });
  } finally {
    fs.rmSync(tgz, { force: true });
  }
}

/** Un argumento entre comillas simples para la shell de Linux. */
const shell = (s) => `'${s.replace(/'/g, "'\\''")}'`;

(async () => {
  const t0 = Date.now();
  const { serveUrl, soltar } = await empaquetar(raiz);
  // `--antes`: lo que el estilo prepara en el paquete ya hecho, antes de dibujar (el documental saca ahí los cuadros de
  // sus clips). Se borra con el paquete.
  if (op.antes) await require(path.resolve(op.antes))({ serveUrl, raiz, op });
  const inputProps = op.props ? JSON.parse(op.props) : undefined;
  const empaquetado = (Date.now() - t0) / 1000;
  const gpuColab = op.colab ? (op.colab === "1" ? "L4" : op.colab) : process.env.SLOTH_COLAB;
  if (gpuColab) {
    const destino = path.resolve(raiz, salida);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    const temporal = path.join(path.dirname(destino), `_render-${process.pid}.mp4`);
    console.log(`Empaquetado en ${empaquetado.toFixed(0)} s; el render va a Colab (${gpuColab}).`);
    await enColab(gpuColab, serveUrl, inputProps, temporal);
    soltar();
    await reemplaza(temporal, destino);
    return;
  }
  const chromiumOptions = { gl: "angle" };
  const navegador = await openBrowser("chrome", { chromiumOptions, logLevel: "error" });
  const base = { serveUrl, chromiumOptions, logLevel: "error", puppeteerInstance: navegador };
  if (op["3d"]) await equipo.tarjeta3D(navegador, desde);
  const composition = await selectComposition({ ...base, id: op.id || "Video", inputProps });
  const frames = op.frames ? op.frames.split("-").map(Number) : null;
  const cuadros = frames ? frames[1] - frames[0] + 1 : composition.durationInFrames;
  const destino = path.resolve(raiz, salida);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const temporal = path.join(path.dirname(destino), `_render-${process.pid}.mp4`);
  console.log(`Render: ${cuadros} cuadros (empaquetado en ${empaquetado.toFixed(0)} s).`);
  const inicio = Date.now();
  let aviso = 0;
  await renderMedia({
    ...base,
    composition,
    inputProps,
    codec: "h264",
    outputLocation: temporal,
    muted: Boolean(op.muted),
    scale: op.scale ? Number(op.scale) : 1,
    crf: op.crf ? Number(op.crf) : undefined,
    x264Preset: op["x264-preset"],
    pixelFormat: op["pixel-format"],
    colorSpace: op["color-space"],
    concurrency: op.concurrency ? (/%$/.test(op.concurrency) ? op.concurrency : Number(op.concurrency)) : undefined,
    offthreadVideoThreads: op["video-threads"] ? Number(op["video-threads"]) : undefined,
    jpegQuality: op["jpeg-quality"] ? Number(op["jpeg-quality"]) : undefined,
    frameRange: frames,
    onProgress: ({ progress }) => {
      if (progress * 10 >= aviso + 1) {
        aviso = Math.floor(progress * 10);
        console.log(aviso < 10 ? `${aviso * 10} % (faltan ${equipo.falta(progress, inicio)})` : "100 %");
      }
    },
  });
  const segundos = (Date.now() - inicio) / 1000;
  console.log(`Render: ${cuadros} cuadros en ${segundos.toFixed(0)} s (${(cuadros / segundos).toFixed(1)} por segundo).`);
  await navegador.close({ silent: true });
  soltar();
  await reemplaza(temporal, destino);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
