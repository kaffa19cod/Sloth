import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { wavDePcm } from '../shared/voz.ts'
import { chromiumDelSistema } from './chromium.ts'
import { ejecutarStudio } from './voz/index.ts'

const exe = chromiumDelSistema(false)
// La primera vez que se abre el navegador en una máquina recién creada (GitHub) tarda hasta 50 s: aquí, y no a cuenta del límite de una prueba.
if (exe) before(() => chromium.launch({ executablePath: exe, headless: true }).then((b) => b.close()))

// AI Studio de mentira: el botón de generar, en inglés o en español, y la voz por la petición de siempre o por otra.
for (const [boton, peticion] of [['Run', '/MakerSuiteService/GenerateContent'], ['Ejecutar', '/MakerSuiteService/GenerateContent'], ['Ejecutar', '/OtraPeticion']])
  test(`AI Studio: la voz sale con el botón «${boton}» y la petición ${peticion}`, { skip: exe ? false : 'no hay Chromium en esta máquina', timeout: 60_000 }, async (t) => {
    const servidor = createServer((req, res) => {
      if (req.url === '/voz.wav') {
        res.setHeader('content-type', 'audio/wav')
        return res.end(wavDePcm([new Uint8Array(24_000 * 2)], 24_000))
      }
      res.setHeader('content-type', 'text/html')
      res.end(req.url === '/' ? `<!doctype html><button>${boton} Ctrl</button>
        <script>document.querySelector('button').onclick = async () => {
          await fetch('${peticion}', { method: 'POST' })
          const a = document.createElement('audio'); a.preload = 'auto'; a.src = '/voz.wav'; document.body.append(a)
        }</script>` : 'ok')
    })
    await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r))
    t.after(() => servidor.close())
    const b = await chromium.launch({ executablePath: exe, headless: true })
    t.after(() => b.close())
    const page = await b.newPage()
    await page.goto(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`)
    const r = await ejecutarStudio(page)
    assert.equal(r?.status(), peticion.includes('GenerateContent') ? 200 : undefined)
  })
