// Abre la composición de `medir.tsx` y escribe en out/medidas.json lo que mide cada objeto. Lo corre `modelos.py recoger`
// desde su proyecto de prueba.
import { renderStill, selectComposition } from "@remotion/renderer";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const { empaquetar } = createRequire(import.meta.url)(join(process.env.FABRICA_SKILLS || join(homedir(), ".claude", "skills"), "video-base", "scripts", "remotion.cjs"));
const { serveUrl, soltar } = await empaquetar(process.cwd(), { entryPoint: resolve("src/modelos/_medir.tsx") });
const chromiumOptions = { gl: "angle" };
let medidas;
const onBrowserLog = ({ text }) => {
  if (text.startsWith("MEDIDAS ")) medidas = JSON.parse(text.slice(8));
};
const composition = await selectComposition({ serveUrl, id: "medir", chromiumOptions });
await renderStill({ serveUrl, composition, frame: 30, output: resolve("out/medir.png"), chromiumOptions, onBrowserLog, timeoutInMilliseconds: 120_000 });
soltar();
if (!medidas) throw new Error("La página no dijo las medidas.");
writeFileSync(resolve("out/medidas.json"), JSON.stringify(medidas));
