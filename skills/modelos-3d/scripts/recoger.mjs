// Encuentra los objetos 3D que un video hizo en su propio código y deja cada uno en un solo archivo, con el formato de la
// biblioteca. Lo corre `modelos.py recoger` desde un proyecto de prueba, que pone esbuild; el video solo se lee:
//
//   node out/_recoger.mjs <carpeta del video> <carpeta de las skills>     → src/modelos/<id>.tsx y out/recogidos.json
//
// Un objeto es un componente exportado de React Three Fiber (`export const Gallina: React.FC<…>`) o una función que lo arma
// con three.js suelto sobre el grupo que le pasan (`function silla(p,x,z,ry,color)`), que se envuelve en uno. No cuentan los
// que piden algo que aquí no se puede inventar (una función, un objeto con forma propia). Lo que trae la plantilla del
// estilo también se recoge: muchos estilos son un video anterior hecho motor, y lo repetido no entra dos veces. Si de verdad dibuja algo, y de qué tamaño, lo mide después `medir.tsx`.
import { build } from "esbuild";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

// La ruta de verdad, sin enlaces: es la que da esbuild, y en Mac la carpeta temporal es un enlace.
const [video, skills] = process.argv.slice(2).map((r) => realpathSync(resolve(r)));
const src = join(video, "src");
const SALTA = new Set(["node_modules", "modelos", "out", "build", ".git"]);
// Los planos, la luz, la cámara y lo plano de cada estilo: usan los objetos, no son uno.
const NO_ES_OBJETO = /^(shots?|tomas?|planos?|escenas?|esc|scene|video|test|ui|fx|lib|raiz|root|index)[A-Z0-9]*\.[jt]sx?$/i;
// Los efectos y las copias en fila son muchas piezas, pero tampoco son un objeto que se busque para otro video.
const EFECTO = /^(Chispas?|Plumas|Grava|Humo|Polvo|Vapor|Gotas|Lluvia|Nieve|Notas|Ondas|Burbujas|Espuma|Petalos|Confeti|Nubes|Brillos?|Destellos?|Fila|Pasan|Estela|Sparks?|Smoke|Dust|Puffs?|Clouds?|Trail)/;

function codigo(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? (SALTA.has(d.name) ? [] : codigo(join(dir, d.name))) : /\.[jt]sx?$/.test(d.name) && !d.name.endsWith(".d.ts") ? [join(dir, d.name)] : []);
}
const leer = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

/** Cada componente exportado: su nombre, su código (hasta la siguiente declaración) y el comentario que lleva encima. */
function componentes(texto) {
  const lineas = texto.split("\n");
  const salen = [];
  lineas.forEach((linea, i) => {
    const m = /^export (?:const ([A-Z]\w*)\s*(?::\s*(?:React\.)?(?:FC|FunctionComponent)\b|=\s*(?:React\.)?(?:memo\(|forwardRef\()?\s*\()|function ([A-Z]\w*)\s*\()/.exec(linea);
    if (!m) return;
    let fin = i + 1;
    while (fin < lineas.length && !/^(export|const|let|var|type|interface|function|class|\/\/|\/\*)\b|^\/[/*]/.test(lineas[fin])) fin++;
    const cuerpo = lineas.slice(i, fin).join("\n").trim();
    if (!/<[A-Za-z]/.test(cuerpo.replace(/React\.FC<[^>]*>/, ""))) return;
    let desde = i;
    while (desde > 0 && /^\s*(\/\/|\/?\*)/.test(lineas[desde - 1])) desde--;
    salen.push({ nombre: m[1] ?? m[2], cuerpo, comentario: limpio(lineas.slice(desde, i)) });
  });
  return salen;
}
/** Un comentario sin sus barras ni sus rayas de separación. */
const limpio = (lineas) => lineas.map((l) => l.replace(/^\s*(\/\/+|\/\*+|\*+\/?)\s?/, "").replace(/\*\/\s*$/, "").replace(/[-─=]{4,}/g, "").trim()).filter(Boolean).join(" ");
function cabecera(texto) {
  const lineas = texto.split("\n");
  let fin = 0;
  if (/^\/\*/.test(lineas[0])) {
    while (fin < lineas.length && !lineas[fin].includes("*/")) fin++;
    return limpio(lineas.slice(0, fin + 1));
  }
  while (/^\/\//.test(lineas[fin] ?? "")) fin++;
  return limpio(lineas.slice(0, fin));
}

/** Parte `texto` por `separa`, sin entrar en paréntesis, llaves, corchetes ni `<>`. */
function partes(texto, separa) {
  const salen = [""];
  let hondo = 0;
  [...texto].forEach((c, i) => {
    if ("({[<".includes(c)) hondo++;
    else if (")}]".includes(c) || (c === ">" && texto[i - 1] !== "=")) hondo--;
    if (!hondo && separa.includes(c)) salen.push("");
    else salen[salen.length - 1] += c;
  });
  return salen.map((s) => s.trim()).filter(Boolean);
}
/** Lo que hay entre el primer `abre` de `texto` y su pareja. */
function dentro(texto, abre, cierra) {
  const i = texto.indexOf(abre);
  if (i < 0) return "";
  let hondo = 0;
  for (let j = i; j < texto.length; j++) {
    if (texto[j] === abre) hondo++;
    else if (texto[j] === cierra && !(cierra === ">" && texto[j - 1] === "=") && --hondo === 0) return texto.slice(i + 1, j).trim();
  }
  return "";
}

/** Las props obligatorias, con un valor que deja verlo: JSX para su Muestra. `null` si pide algo que no se puede inventar. */
function obligatorias(cuerpo, texto) {
  const firma = /^export const \w+\s*:\s*React\.FC\s*</.test(cuerpo) ? dentro(cuerpo, "<", ">")
    : /^export [^(]*\(\s*\{[^)]*\}\s*:/.test(cuerpo) ? cuerpo.slice(cuerpo.indexOf("}") + 1).replace(/^\s*:\s*/, "").replace(/\)\s*(=>|\{)[\s\S]*$/, "") : "";
  let tipo = firma;
  if (/^\w+$/.test(tipo)) {
    const i = texto.search(new RegExp(`^(export )?(type|interface) ${tipo}\\b`, "m"));
    if (i < 0) return null;
    tipo = `{${dentro(texto.slice(i), "{", "}")}}`;
  }
  if (!tipo.startsWith("{")) return tipo ? null : "";
  const sale = [];
  for (const campo of partes(dentro(tipo, "{", "}"), ";,\n")) {
    const m = /^(\w+)(\?)?\s*:\s*([\s\S]+)$/.exec(campo);
    if (!m) return null;
    const [, nombre, opcional, t] = m;
    if (opcional) continue;
    let v;
    const literal = /^\|?\s*('[^']*'|"[^"]*"|-?[\d.]+)\s*(\||$)/.exec(t);
    if (literal) v = literal[1];
    else if (nombre === "t" && t === "number") v = "t";
    else if (t === "number") v = /^(s|k|r|w|h|l|d|n|R|L|W|H|escala|alto|ancho|largo|size|scale)$/.test(nombre) ? "1" : "0";
    else if (t === "boolean") v = "true";
    else if (t === "string") v = /^(c|col|color|tono)\w*$/i.test(nombre) ? '"#e8a33d"' : '""';
    else if (/^(V3|\[number, ?number, ?number\])$/.test(t)) v = "[0, 0, 0]";
    else if (/^(React\.)?ReactNode$/.test(t)) v = "null";
    else return null;
    sale.push(`${nombre}={${v}}`);
  }
  return sale.join(" ");
}

const plano = (t) => t.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
const kebab = (n) => n.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();


/** Dónde acaba lo que abre la llave de `texto` en `i`. */
function hasta(texto, i) {
  let hondo = 0;
  for (let j = i; j < texto.length; j++) {
    if (texto[j] === "{") hondo++;
    else if (texto[j] === "}" && --hondo === 0) return j + 1;
  }
  return texto.length;
}
/** Las funciones que arman un objeto con three.js suelto (`function silla(p,x,z,ry,color){…}`), como en los estilos PS2 y Relatos. */
function constructores(texto) {
  const salen = [];
  for (const m of texto.matchAll(/^(?:export )?function ([a-z]\w*)\s*\(/gm)) {
    const resto = texto.slice(m.index + m[0].length - 1);
    const params = dentro(resto, "(", ")");
    const llave = resto.indexOf("{", resto.indexOf(")", params.length));
    const cuerpo = texto.slice(m.index, m.index + m[0].length - 1 + hasta(resto, llave));
    const antes = texto.slice(0, m.index).replace(/\n$/, "").split("\n");
    let desde = antes.length;
    while (desde > 0 && /^\s*(\/\/|\/?\*)/.test(antes[desde - 1])) desde--;
    salen.push({ funcion: m[1], params: partes(params, ","), cuerpo, comentario: limpio(antes.slice(desde)) });
  }
  return salen;
}
// El primero es donde se pone; dónde y hacia dónde mira, en el origen; lo demás con su valor por omisión.
const PADRE = /^(p|m|g|padre|mundo|grupo|parent|escena|raiz)$/;
const SITIO = /^(x|y|z|rx|ry|rz)$/;
const LITERAL = /^(-?(\d+\.?\d*|\.\d+)(e-?\d+)?|'[^'\n]*'|"[^"\n]*"|true|false|null)$/;
/** Los argumentos para llamarla sola; los que no tienen valor por omisión, de una llamada del video con valores fijos. */
function argumentos(funcion, params, textos) {
  if (!PADRE.test(params[0] ?? "")) return null;
  const llamadas = textos.flatMap((t) => [...t.matchAll(new RegExp(`\\b${funcion}\\(`, "g"))].map((m) => partes(dentro(t.slice(m.index), "(", ")"), ",")));
  const pide = (llamada) => {
    const args = params.slice(1).map((p, i) => {
      const nombre = p.split("=")[0].trim();
      if (SITIO.test(nombre)) return "0";
      if (p.includes("=")) return "undefined";
      return LITERAL.test(llamada?.[i + 1] ?? "") ? llamada[i + 1] : null;
    });
    if (args.includes(null)) return null;
    while (args.at(-1) === "undefined") args.pop();
    return args;
  };
  return pide(undefined) ?? llamadas.map(pide).find(Boolean) ?? null;
}

const vistos = new Set();
const recogidos = [];
mkdirSync(resolve("out"), { recursive: true });
const archivos = codigo(src);
const textos = archivos.map(leer);
for (const [k, archivo] of archivos.entries()) {
  if (NO_ES_OBJETO.test(basename(archivo))) continue;
  const texto = textos[k];
  if (!/from ['"](three|@react-three\/fiber)|<(mesh|group|instancedMesh)\b|\/lib['"]/.test(texto)) continue;
  const desde = JSON.stringify("./" + relative(src, archivo).replaceAll("\\", "/"));
  const candidatos = [];
  const suyos = componentes(texto);
  for (const { nombre, cuerpo, comentario } of suyos) {
    const props = obligatorias(cuerpo, texto);
    if (props === null) continue;
    const usaT = /\{t\}/.test(props);
    candidatos.push({ nombre, cuerpo, comentario, anima: usaT || /\bt\b[?]?: number/.test(cuerpo.slice(0, 600)), entrada: [
      'import React from "react";',
      ...(usaT ? ['import { useCurrentFrame, useVideoConfig } from "remotion";'] : []),
      `import { ${nombre} } from ${desde};`,
      `export { ${nombre} };`,
      usaT
        ? `export const Muestra = () => { const t = useCurrentFrame() / useVideoConfig().fps; return <${nombre} ${props} />; };`
        : `export const Muestra = () => <${nombre} ${props} />;`,
    ].join("\n") });
  }
  // Con three.js suelto, la función se envuelve en un componente que la llama sobre un grupo propio.
  if (/from ['"]three['"]/.test(texto)) {
    for (const { funcion, params, cuerpo, comentario } of constructores(texto)) {
      const args = argumentos(funcion, params, textos);
      if (!args) continue;
      const nombre = funcion[0].toUpperCase() + funcion.slice(1);
      candidatos.push({ nombre, cuerpo, comentario, anima: false, suelta: funcion, entrada: [
        'import React, { useMemo } from "react";',
        'import { Group } from "three";',
        `import { ${funcion}__ as construir } from ${desde};`,
        `// Arma el objeto con three.js y lo pone en la escena. Mide como en el video; sus props van al grupo (position, scale…).`,
        `export const ${nombre} = (props) => {`,
        `  const grupo = useMemo(() => { const g = new Group(); construir(${["g", ...args].join(", ")}); return g; }, []);`,
        "  return <primitive object={grupo} {...props} />;",
        "};",
        `export const Muestra = () => <${nombre} />;`,
      ].join("\n") });
    }
  }
  for (const { nombre, cuerpo, comentario, anima, entrada, suelta } of candidatos) {
    const id = kebab(nombre);
    if (vistos.has(id) || EFECTO.test(nombre)) continue;
    // Una función sin `export` se deja ver solo mientras se arma el archivo suelto.
    const exporta = { name: "exporta", setup(b) {
      b.onLoad({ filter: /.*/ }, (a) => resolve(a.path) === resolve(archivo) && suelta
        ? { contents: `${leer(archivo)}\nexport { ${suelta} as ${suelta}__ };`, loader: archivo.endsWith("x") ? "jsx" : "js" } : undefined);
    } };
    let junto;
    try {
      const r = await build({
        stdin: { contents: entrada, resolveDir: src, loader: "tsx", sourcefile: "recogido.tsx" },
        bundle: true, write: false, format: "esm", packages: "external", jsx: "preserve", charset: "utf8", target: "es2022",
        treeShaking: true, loader: { ".json": "json", ".js": "jsx" }, logLevel: "silent", plugins: suelta ? [exporta] : [],
      });
      junto = r.outputFiles[0].text.replace(/\r\n?/g, "\n");
    } catch {
      continue; // No compila solo: no es un objeto suelto.
    }
    // Lo que lee archivos del video o detiene el render no puede vivir en la biblioteca.
    if (/\b(staticFile|delayRender)\d*\(/.test(junto)) continue;
    // `export { X, Muestra }` del final pasa a cada declaración, que es como la biblioteca lee un modelo.
    junto = junto.replace(/^\/\/ .*\.(?:[jt]sx?|json)$\n/gm, "").replace(/\nexport \{[^}]*\};\s*$/, "\n");
    let bien = true;
    for (const n of [nombre, "Muestra"]) {
      const antes = junto;
      junto = junto.replace(new RegExp(`^var ${n} = `, "m"), `export const ${n}: React.FC<any> = `);
      if (junto === antes) junto = junto.replace(new RegExp(`^function ${n}\\(`, "m"), `export function ${n}(`);
      bien &&= junto !== antes;
    }
    if (!bien) continue;
    if (!/^import React\b/m.test(junto)) junto = `import React from "react";\n${junto}`;
    vistos.add(id);
    recogidos.push({ id, nombre, archivo: relative(video, archivo).replaceAll("\\", "/"), // La cabecera del archivo habla del objeto si el archivo es de uno o dos; si es de muchos, no.
      descripcion: comentario || (suyos.length < 3 && !suelta ? cabecera(texto) : ""), anima, codigo: junto });
  }
}
writeFileSync(resolve("out", "recogidos.json"), JSON.stringify(recogidos));
console.log(`${basename(video)}: ${recogidos.length} componentes por medir`);
