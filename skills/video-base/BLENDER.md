# Blender

El 3D de La Fábrica va con three.js dentro de Remotion (se ve en vivo en el estudio). Un estilo cuya card lleva
`"blender": true` lo hace en Blender: La Fábrica lo pide como requisito de ese estilo y lo baja (Opciones → Equipo →
Herramientas de video). Sin esa marca, no cuentes con Blender.

- Se llama igual en los tres sistemas: `blender`, sin ventana: `blender -b -P script.py -- <argumentos>`. Los
  argumentos del script van después de `--` (`sys.argv[sys.argv.index('--') + 1:]`).
- El script es Python de Blender (`bpy`), en la carpeta del estilo; lo que hace (escena, render, exportar) va ahí, no en
  la línea de comandos. Una escena guardada se abre con `blender -b escena.blend -P script.py`.
- Para modelos: exporta `.glb` (`bpy.ops.export_scene.gltf(filepath=..., export_format='GLB')`) y guárdalo en la
  biblioteca con `modelos.py importar` de `modelos-3d`: así el video lo puede usar con three.js y el siguiente no lo
  vuelve a hacer.
- Para renders: EEVEE (`scene.render.engine = 'BLENDER_EEVEE'`; en Blender 4.x era `BLENDER_EEVEE_NEXT`) salvo que haga falta Cycles; cuadros PNG a
  `out/blender/` y FFmpeg los une. Cada cuadro tarda: prueba con pocos y baja la resolución antes del render final.
- El video sale del render, no del motor en vivo: el estudio no lo ve hasta que hay cuadros.
