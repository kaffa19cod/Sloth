---
name: crear-estilo
description: Crea un estilo de video nuevo dentro de La Fábrica, con su card, a partir de lo que el usuario cuenta o de videos de ejemplo, o cambia uno que ya hizo. Arma la skill del estilo junto a las de La Fábrica, reusando video-base y el estilo más parecido, y su card con sus etapas para que se vea en el estudio. La lanza la card «Nuevo estilo»; úsala también cuando pidan hacer su propio estilo, una card nueva o un formato de video que La Fábrica no trae.
---

# Nuevo estilo

Trabajas en la carpeta de las skills de La Fábrica (`<skills>`, donde arrancas). Ahí hay una carpeta por estilo y `video-base`,
lo que comparten. El estilo nuevo es otra carpeta ahí, `<skills>/<id>/`, y su card va en `<skills>/../data/tus-cards.json`.
La Fábrica la enseña en el inicio en cuanto ese archivo cambia, y enlaza la skill donde la buscan Claude y Codex.

**No cambies los estilos de La Fábrica** (`video-el-diff`, `video-explicativo`, `reel-collage`, `video-documental`,
`frutinovela`, `video-base`, `modelos-3d` y esta): cada versión de La Fábrica los vuelve a poner como venían. Para partir de uno, cópialo.

## Pasos

1. **Entender el video.** Lo que hace falta saber, y nada más: de qué van los videos, cuánto duran, de dónde sale la voz
   (la graba el usuario, una voz de AI Studio o una de `edge-tts`), si sale una persona o un personaje y cómo se ve. El formato no se
   pregunta: todo estilo hace los dos, vertical (TikTok, Reels, Shorts) y horizontal (YouTube), y el usuario elige uno
   en La Fábrica cada vez. Si sus ejemplos son de uno solo, el otro lo acomodas tú ([FORMATO.md](../video-base/FORMATO.md)). Si mandó ejemplos, bájalos fuera de las skills, a
   `<skills>/../trabajo/<id>/referencias`, con `python <skills>/video-base/scripts/fuente.py <url> <carpeta>`, y míralos
   en una hoja (`node <skills>/video-base/scripts/hoja.mjs <video> <png> --cada 0.5`). Lo que no esté claro, pregúntalo en
   un solo mensaje. Listo cuando puedes describir el estilo en tres líneas y el usuario está de acuerdo.
2. **Partir del más parecido.** Copia a `<skills>/<id>/` el estilo de La Fábrica que más se le parece, sin lo que juntó quien
   lo usa (`huellas/`, `series/banco/` y, del reel, `personaje/`):
   - `video-explicativo`: explica algo, un mundo 3D que la cámara recorre, la voz del usuario.
   - `reel-collage`: sketch de comedia con recortes de la persona sobre fotos reales y voz de `edge-tts`.
   - `video-documental`: una toma hablando a cámara, cubierta de material real que cambia cada segundo.
   - `video-el-diff`: noticiero seco con material original de una noticia.
   - `frutinovela`: personajes generados que hablan con sus voces, clip por clip en Google Flow, sin Remotion.
   `<id>` va en minúsculas y con guiones (`receta-rapida`), y no es el de ningún estilo que ya exista. En la copia,
   busca el nombre del original (`video-documental`, `reel-collage`…) en todos los archivos y cámbialo por `<id>`:
   algunos scripts se buscan a sí mismos por él, y si no, seguirían usando el original. `video-base` se queda igual.
   En cuanto está la copia, escribe su card (paso 4) con el título y la descripción que acordaron, y las `etapas` del
   original: así sale en el inicio desde ya, aunque el hilo se corte. Al final la ajustas a lo que quedó.
   Listo cuando la carpeta está y su card sale en el inicio de La Fábrica.
3. **Hacerlo suyo.** Reescribe `SKILL.md` para el estilo nuevo: arriba `name: <id>` y una `description` en español que
   diga qué hace y cuándo usarla. Pasos numerados, cada uno con su «Listo cuando…». El proyecto de cada video va en la
   carpeta de la línea `Carpeta: <nombre>` del mensaje, con ese nombre exacto (la pone La Fábrica y su estudio la busca ahí).
   Cambia la plantilla de Remotion, los scripts y los textos de apoyo (guion, escenas) a lo que pide el estilo; quita lo
   que no use. Lo que ya resuelve `video-base` (bajar, transcribir, masterizar, comprobar, la portada) se usa desde ahí.
   **Siempre los dos formatos:** La Fábrica manda `Formato: vertical` o `Formato: horizontal` en el mensaje, la plantilla
   compone el que llegue (1080×1920 o 1920×1080) y `SKILL.md` lleva su sección «Formato», que dice qué hace con cada
   línea y cómo se acomoda en cada uno ([FORMATO.md](../video-base/FORMATO.md)).
   **La voz, como elija el usuario:** si el estilo lleva voz narrada, el mensaje puede traer la línea `Voz:` (mandarla
   él o generarla tú en AI Studio). `SKILL.md` dice en qué paso está el guion y remite a
   [VOZ.md](../video-base/VOZ.md) para lo demás.
   **Si hace 3D en código:** con React Three Fiber, y `SKILL.md` pide que cada objeto sea un componente exportado
   (`export const Gallina: React.FC<…>`) con un comentario encima que diga qué es. Así La Fábrica los pasa sola a la
   biblioteca al terminar cada video ([modelos-3d](../modelos-3d/SKILL.md), «Lo que se guarda solo»); con funciones de three sueltas, no.
4. **La card.** No la escribas a mano en ningún JSON de La Fábrica: escríbela en `<skills>/../trabajo/<id>/card.json` y
   guárdala con `python -B -X utf8 <esta skill>/scripts/estilo.py card <skills>/../trabajo/<id>/card.json`, que la pone
   en `data/tus-cards.json` (créala o cámbiala, sin tocar las demás) y dice qué está mal si algo lo está. La guardaste en
   el paso 2; ahora déjala como quedó el estilo: sus `etapas`, su `description` y lo demás, y vuelve a guardarla.

   ```json
   {
     "id": "<id>",
     "title": "Receta rápida",
     "description": "Una receta en 30 segundos: los ingredientes vuelan a la olla y tu voz cuenta los pasos.",
     "skill": "<id>",
     "version": "1.0",
     "basadoEn": "video-explicativo",
     "icon": "claqueta",
     "guia": {
       "das": "Solo el nombre del platillo; la voz la grabas cuando te da el guion.",
       "entrega": "Un video de 30 segundos, vertical u horizontal, con su portada.",
       "ejemplo": "Hazme la receta de unos chilaquiles rojos.",
       "herramientas": ["codigo", "tu-voz"],
       "agentes": ["claude"]
     },
     "etapas": [
       { "nombre": "Guion", "listo": "guion.md", "copiar": true, "fase": "guion" },
       { "nombre": "Tu voz", "listo": "fuentes/voz/original.wav", "espera": "Graba el guion y súbelo aquí.", "fase": "sonido" },
       { "nombre": "Video", "listo": "out/!(render*|borrador*|_*).mp4", "fase": "video" },
       { "nombre": "Portada", "listo": "portada.png", "fase": "entrega" }
     ]
   }
   ```

   - `etapas`: los pasos que el estudio enseña; `listo` es un glob dentro de la carpeta del video que existe cuando el
     paso está hecho. `fase` es una de `idea`, `guion`, `sonido`, `video`, `entrega`, en ese orden. La etapa «Video» no
     cuenta borradores ni partes (por eso no es `out/*.mp4`), y siempre hay una de `entrega` con su portada. `espera` es lo que
     le toca hacer al usuario; `copiar`, que el texto se lee en voz alta; `muestra`, qué se enseña si no es lo de `listo`.
   - `version`: la que se ve en su card. Un estilo nuevo es la `1.0`.
   - `basadoEn`: el estilo de La Fábrica que copiaste en el paso 2. Con él, La Fábrica instala los paquetes de Python que ese
     usa y sabe de dónde viene al compartirlo. Si copiaste uno instalado de la comunidad (su card tiene
     `origen.publicacion`), pon el `basadoEn` de aquel y además `"deComunidad": "<su origen.publicacion>"`: así, al
     compartir el tuyo, cuenta como su variante y su autor gana puntos.
   - `guia`: cómo se usa, para quien lo instale de la comunidad, donde es obligatoria; sale bajo el nombre del estilo y
     ya escrita al compartirlo. Cada campo, una oración en llano y con lo que quedó de verdad: `das` (lo que pone el
     usuario cada vez), `entrega` (qué video sale, de cuánto y en qué formatos), `ejemplo` (un mensaje real, listo
     para mandar) y, solo si hace falta algo aparte de La Fábrica, `necesita` (Google Flow con créditos, fotos suyas…).
     Y dos listas, iguales para todos los estilos: `herramientas`, con qué hace el video (`codigo`, `flow-imagenes`,
     `flow-clips`, `chatgpt`, `voz-ia`, `tu-voz`, `internet`, `modelos-3d`; solo `codigo` si no usa nada más), y
     `agentes`, con cuáles lo probaste de verdad (`claude`, `codex`, `opencode`…): el de la prueba del paso 5.
   - `icon`: uno de trazo, nunca un emoji: `noticiero`, `pizarra`, `claqueta`, `risa`, `video`, `imagen`, `megafono`,
     `personas`, `foco`, `globo`, `escena`, `sonido`, `calendario`, `lapiz`.
   - `lote: { "prefijo": "<algo>-" }` si sirve hacer varios a la vez, uno por enlace.
   - El selector de formato (Vertical u Horizontal) sale solo en toda card con `etapas`: no lleva nada para eso. El de
     la voz (mandarla tú o una de AI Studio), también; si la voz es la grabación a cámara del usuario, `"voz": false`,
     y si el estilo hace la suya (edge-tts), `"voz": { "propia": "Voz de edge-tts" }`. Si hace sus clips con
     `generar_video` (Google Flow), `"clips": true`: el compositor deja elegir el modelo (`video-base/FLOW.md`). Si su
     final corre `musica.py --poner` de video-base con la línea `Música: de fondo`, `"musica": true`: el menú de la voz
     deja encenderla.
     Si hace su 3D en Blender y no en three.js, `"blender": true`: La Fábrica lo pide como requisito de ese estilo
     ([BLENDER.md](../video-base/BLENDER.md)). Sin ella, el 3D va con three.js.

   Listo cuando `estilo.py card` la guarda sin quejarse, la card sale en el inicio de La Fábrica, sus `etapas` son las del estilo nuevo
   y su `guia` dice lo que el estilo pide y entrega.
5. **Probar.** Haz un video de prueba corto (de 10 a 15 s) siguiendo la skill nueva, en el formato de sus ejemplos (si
   no hubo, vertical), en `<skills>/../trabajo/<id>/prueba`: si pide la voz del usuario, usa una de `edge-tts` solo para
   probar. El otro formato no se prueba aquí: lo comprueba su sección «Formato» de `SKILL.md`, y el primer video que el
   usuario pida en ese formato. Arregla lo que falle en la skill, no en el video. Listo cuando sale el MP4 y lo miraste
   en una hoja. No entregues con la prueba pendiente: si no sale (sin créditos, sin cuenta, un error que no puedes
   arreglar), di por qué y qué tiene que hacer el usuario, y que la card no está lista hasta que salga.
6. **Pasarlo por la vara.** Corre `python -B -X utf8 <esta skill>/scripts/estilo.py comprobar <id>`: dice cuáles de los
   requisitos marcados **(La Fábrica)** en [lo que necesita todo estilo](../video-base/ESTILO.md) no cumple. Arréglalos y
   vuelve a correrlo. De los demás, lee solo los que no llevan esa marca y arregla el que no cumpla: es con lo que se
   aprueba si luego lo comparte. Listo cuando `comprobar` sale limpio y cumple los que no marca.
7. **Entregar.** Antes, mira que el MP4 de prueba exista en el disco. Empieza con una línea clara: «Tu card
   «<nombre>» ya está lista: ya puedes usarla.» (o, si faltó la prueba, «Tu card aún no está lista: falta…»). Luego,
   en pocas líneas, qué hace su estilo, qué le va a pedir cada vez y dónde está la prueba.

## Cambiar un estilo tuyo

Si pide cambiar uno que ya hizo (está en `tus-cards.json`), cambia su carpeta y su card; los de La Fábrica, nunca (cópialo
con otro `id` si quiere uno parecido). Sube su `version`: el segundo número si el cambio se nota en los videos
(`1.0` → `1.1`), y el primero si lo rehiciste a fondo (`1.4` → `2.0`). Si no tenía, era la `1.0`. Para borrarlo, que use la ✕ de su card: quita la card y guarda la skill en
`<skills>/../data/skills-tuyas/<fecha> estilo borrado <id>/`, de donde se recupera si se arrepiente.

## Compartir un estilo

Un estilo tuyo se comparte con «Compartir» en su card: en la comunidad (sección Estilos) o como archivo
`.fabrica-estilo`, que otro instala con «Importar». Viaja solo su carpeta, sin `huellas/`, `series/banco/` ni, si partió
del reel, `personaje/`.

Lo que tiene que cumplir es [lo que necesita todo estilo](../video-base/ESTILO.md), nada más y nada menos. «Compartir»
dice antes de mandarlo lo que La Fábrica comprueba solo y no cumple: cuando te pidan arreglarlo, arregla eso sin cambiar lo
que el estilo hace, y repasa los demás requisitos. Si la card de un estilo de antes no trae su `guia` o su `version`,
escríbelas.

Para compartirlo hace falta además un video entero hecho con él en La Fábrica, con su hilo: de ese hilo sale su prueba (con
qué agente se hizo, cuánto costó y cuánto tardó), que nadie escribe. La prueba del paso 5 sirve.

Ya en la comunidad, La Fábrica lo lee solo: si cumple todo se aprueba y sale en la tienda; si le falta algo, lo dice en los
comentarios de su publicación y, arreglado, «Compartir» otra vez pone al día esa misma publicación. Lo que su autor
añade para conectarse a internet, lanzar otros programas o tocar archivos lo aprueba el creador de La Fábrica a mano: si se
puede hacer con lo que `video-base` ya trae, mejor.

Al terminar un estilo, dile en una línea que puede compartirlo en Comunidad → Estilos: la comunidad se reparte la mitad
de los apoyos con tarjeta según cuánta gente usa cada estilo (personas que hacen videos con él, sus videos y sus
variantes). Participar es opcional: si quiere su parte, pone su Binance ID en el recuadro del fondo, arriba de la
comunidad, y ahí le llega. El primer reparto es el 1 de enero de 2027.

## Adaptar un estilo instalado

Cuando piden adaptar un estilo instalado, el mensaje dice qué archivos de `video-base` cambiaron desde La Fábrica donde se hizo.
Lee cómo son ahora y cambia la skill del estilo (`<skills>/<id>/`) para que use lo de ahora: nombres de scripts, sus
argumentos, lo que dice cada guía. `video-base` no se toca. Luego haz la prueba corta del paso 5, en vertical. Listo
cuando sale el MP4 y le dices al usuario en pocas líneas qué cambiaste.

## Revisar una skill de fuera

Cuando piden revisar una skill importada antes de usarla, **no corras nada** de ella (ni sus scripts, ni sus comandos de
ejemplo): solo lees. Lee su `SKILL.md` y cada script que nombra el mensaje, entero, y contesta en pocas líneas:

- Qué hace cada script, en palabras de quien hace videos (une audio, quema subtítulos, renderiza…).
- Lo que toca fuera de su carpeta y de la del video: internet (a qué sitios), archivos de otras carpetas, borrar,
  instalar programas o paquetes, credenciales, el registro o tareas programadas.
- Lo que necesita instalado (FFmpeg, Blender, Python con qué paquetes…) y si La Fábrica ya lo trae.
- Un veredicto: «se puede usar», «se puede usar, pero…» o «no la usaría», con el porqué.

Si algo es peligroso o no se entiende (código ofuscado, descargas que se ejecutan, `rm -rf` con rutas armadas), dilo
primero y recomienda borrarla con la ✕ de su card. Si es segura, ofrece adaptarla («Adaptar una skill de fuera»).

## Adaptar una skill de fuera

Cuando piden volver estilo una skill que se importó de fuera (un zip de otro creador o unos `.md` con la guía de un
estilo y sus reglas; su card trae `origen.zip`), ya está en `<skills>/<id>/` con una card sin etapas. El video que hace
**no cambia**: no reescribes su motor, sus scripts ni su look, los envuelves.

1. Lee todas sus instrucciones (su `SKILL.md`, el `CLAUDE.md` de un kit, cada `.md` de reglas) y apunta su proceso:
   qué pide, qué archivos va dejando y qué entrega. Si son solo reglas sin motor, parte del estilo de La Fábrica que más
   se parece (paso 2) y vuelve esas reglas parte de su `SKILL.md`: lo que se hace y lo que no.
2. Que cada video vaya a la carpeta de la línea `Carpeta:` y lea `Formato:` y `Voz:` (paso 3). Si solo sabía un formato,
   acomoda el otro. De `video-base` toma lo que le falte (la portada, masterizar), no lo que ya resuelve a su manera.
3. Su card (paso 4): sus `etapas` apuntan a los archivos que ya deja, cada una con su `fase`; quita el `cwd` si sus
   videos ya van a `Carpeta:`. Si su 3D es de Blender, `"blender": true`. Sube su `version` a `1.0` y escribe su `guia`.
   Si el mensaje nombra un hilo donde ya se usó tal cual, mira la carpeta de ese video: ahí están los archivos reales.
4. Que se vea en vivo, como los nativos. Si arma un proyecto de Remotion, el motor de la fase Video lo pinta solo. Si no
   (Blender, FFmpeg, una página), sus avances son las etapas: los cuadros de prueba, las hojas de fotogramas y el
   `preview` que ya deja van en etapas con su `muestra`, y cada render de prueba (MP4) en una etapa de la fase `video`,
   que el reproductor enseña en cuanto sale. Si no dejaba avances, que deje al menos uno barato antes del render final.
5. Haz la prueba corta del paso 5, en vertical, y compárala con lo que hacía antes: tiene que verse igual y el estudio
   tiene que ir enseñando sus avances. Listo cuando sale el MP4 y le dices al usuario en pocas líneas qué cambiaste.

## Reglas

- Todo lo que ve el usuario, en español.
- El material de otros se mide y se describe; no se copia a la skill (ni sus videos, ni sus cuadros, ni sus textos).
- Sencillo antes que completo: un estilo con cuatro etapas que funciona vale más que uno con diez a medias.
