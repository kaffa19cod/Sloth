# El render en Colab (prueba)

Rama de prueba, diciembre de 2026. La idea: lo que no depende del agente (el render, luego la voz y Blender) corre en el
Colab de cada quien, con sus unidades de cómputo (Google AI Pro, Colab Pro…). Se enciende una máquina, se usa y se borra.
Cada usuario conecta **su propio** Colab: los términos de Colab no dejan dar acceso al tuyo a otros.

El código: `skills/video-base/scripts/colab.mjs` (la API de Colab y el Jupyter de la máquina), `colab-render.mjs` (lo que
corre allá) y `render.cjs --colab`. Se prueba con `server/colab.test.ts`, contra una API y un Jupyter de mentira.

## Conectarlo, una vez

1. En [Google Cloud](https://console.cloud.google.com/), con la cuenta de tu plan, crea un proyecto y activa la
   **Colab API** (`colaboratory.googleapis.com`).
2. Pantalla de consentimiento de OAuth: tipo «Externo», en modo de prueba, con tu correo como usuario de prueba. Añade el
   permiso `https://www.googleapis.com/auth/colaboratory`.
3. Credenciales → Crear ID de cliente OAuth → **Aplicación de escritorio**. Baja el JSON.
4. `node skills/video-base/scripts/colab.mjs conectar <cliente.json> --proyecto=<id del proyecto>` y autoriza en el
   navegador. Queda en `%APPDATA%\lafabrica\colab.json`.
5. `node skills/video-base/scripts/colab.mjs estado`: tu plan y qué GPU puedes pedir.

## Medir

- `colab.mjs prueba --gpu=L4`: cuánto tarda en encender, núcleos, memoria y GPU, y subir y bajar 50 MB. La borra al final.
- Un render: en la carpeta de un video, el mismo comando que usa su estilo con `--colab=L4` (o `SLOTH_COLAB=L4` en el
  entorno, que vale para los renders del agente). Dice cuánto tardó cada parte: empaquetar, subir, preparar la máquina,
  dibujar y bajar. Compáralo con el mismo render sin `--colab`.
- Si el 3D sale mal o falla Chrome, prueba `--colab-gl=swangle` (sin GPU) para ver si es la tarjeta.

## Lo que aún no se sabe

- Si `/api/contents` en pedazos y `/files` funcionan igual en Colab que en un Jupyter normal (en la prueba de mentira, sí).
- Cuántos núcleos trae cada máquina y si el Chrome de Remotion usa su GPU (`angle-egl`).
- Cuánto gasta de verdad: Google no publica las unidades por hora; se ve en colab.research.google.com tras cada prueba.
