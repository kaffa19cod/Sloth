# El canal

Se lee si el mensaje trae `Canal:`, que llevan todos los vídeos. El usuario eligió al pedir el vídeo para qué canal es
(Opciones → Canales): su nombre, las redes donde publica y la carpeta donde se entrega
(`<carpeta>/canales/<canal>/<vídeo>-<fecha>`). Con `Canal: ninguno`, no eligió canal: se entrega en
`<carpeta>/estilos/<estilo>/<vídeo>-<fecha>` y `publicar.md` va para las cuatro redes. Desde esa carpeta sube el vídeo a
mano: la pantalla «Publicar» de «Mis videos» la abre y enseña `publicar.md` con un «Copiar» en cada texto.

## Qué entregas

Al terminar el vídeo, en esa carpeta:

- **El vídeo final y la miniatura.** Los copia La Fábrica sola al acabar cada turno (el MP4 terminado y `portada.png`
  como `miniatura.png`; sin portada, el primer cuadro del vídeo como `miniatura.jpg`). No los copies tú; si el vídeo es horizontal, la miniatura es la de YouTube
  ([PORTADA.md](PORTADA.md)).
- **`publicar.md`**, que escribes tú con lo que ya sabes del vídeo (el guion, el gancho, la marca). Una sección por cada
  red de la línea `Canal:`, y nada de las que no están:

```markdown
# <Título del vídeo>

## YouTube
**Título:** <hasta 100 caracteres; el gancho, no el resumen>
**Descripción:**
<3 a 6 líneas: de qué va, lo que se aprende y una llamada a suscribirse>
**Tags:** tag uno, tag dos, … (10 a 15, separados por comas, sin #)

## TikTok
**Descripción:** <1 o 2 líneas con el gancho> #hashtag #hashtag … (3 a 6)

## Instagram
**Descripción:** <2 a 4 líneas> #hashtag … (5 a 10)

## Facebook Reels
**Descripción:** <1 a 3 líneas> #hashtag … (3 a 5)
```

El `# <Título del vídeo>` le da nombre al MP4 y a la carpeta de la entrega (La Fábrica los renombra al acabar el turno):
que sea el título de verdad, no el pedido. Si después vuelves a escribir en la carpeta de la línea `Canal:`, La Fábrica lo
pasa a la de ahora.

En el idioma del vídeo, con sus acentos, y cada texto pensado para su red (YouTube busca palabras; TikTok e Instagram,
el gancho). Sin emojis de relleno. Si haces otra versión del vídeo, pon al día el mismo `publicar.md`.
