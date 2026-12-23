# La Fábrica desde otra computadora de tu red

Fecha: 2026-12-23

## Contexto

Se pidió dejar La Fábrica trabajando en la PC y usarla desde una laptop con menos recursos, con los mismos estilos y chats,
y que se sienta lo más fluida posible. La web (ADR 0025) lo hace por un túnel de Cloudflare: cada clic sale a internet y
vuelve, y su entrada pide un dominio. La puerta del celular (ADR 0034) ya va por la red, pero solo da la API.

## Decisión

- **Una puerta aparte en la red** (`server/en-red.ts`, el puerto de La Fábrica más dos), apagada hasta que se enciende en
  Opciones → Otros dispositivos → Desde otra computadora. Da la interfaz entera, del mismo servidor, sin copiar nada.
- **Entra un navegador conectado con un código** de un solo uso y diez minutos. Recibe una cookie (`HttpOnly`,
  `SameSite=Strict`) y en `data/en-red.json` queda su resumen: reiniciar no lo desconecta; quitarlo en Opciones, sí.
- **Lo que pasa se reconoce por la puerta, no por su `Host`** (`esSuya`): cualquiera de la red puede escribir
  `Host: localhost`. Solo se atienden direcciones privadas y de Tailscale, y un `Origin` ajeno se corta.
- **Fuera de casa, con Tailscale** en las dos computadoras: sigue siendo una conexión directa siempre que se puede, y cifrada.

## Consecuencias

- Va por http. En la red de casa la protege el Wi-Fi; en una red ajena, entrar por la dirección de Tailscale.
- Por http el navegador no da el micrófono (el dictado y grabar la voz se hacen en la PC) ni el portapapeles, que se suple
  en `web/src/web.ts`.
- La vista en vivo del estudio y los modelos 3D se dibujan en la laptop, en el proceso de la página, como en la web.
