"""
La card y la vara de un estilo tuyo, sin escribir JSON a mano ni leer los 30 requisitos uno por uno. Habla con La Fábrica
(`FABRICA_URL`), que guarda la card en data/tus-cards.json y comprueba lo que se puede comprobar solo
(`server/estilos.ts`, `server/estilos-requisitos.ts`).

    python -B -X utf8 <esta skill>/scripts/estilo.py card <card.json>   # la guarda (crea o cambia), o dice qué está mal
    python -B -X utf8 <esta skill>/scripts/estilo.py comprobar <id>     # lo que no cumple de los marcados (La Fábrica)

Sale con 1 si algo falla, con el porqué en español.
"""
import json
import os
import sys
import urllib.error
import urllib.request


def pedir(ruta: str, datos: dict) -> dict:
    url = os.environ.get('FABRICA_URL')
    if not url:
        sys.exit('No está FABRICA_URL: corre esto desde un hilo de La Fábrica.')
    req = urllib.request.Request(url + ruta, data=json.dumps(datos).encode('utf8'), headers={'content-type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode('utf8'))
    except urllib.error.HTTPError as e:
        try:
            sys.exit(json.loads(e.read().decode('utf8')).get('error') or str(e))
        except ValueError:
            sys.exit(str(e))
    except urllib.error.URLError as e:
        sys.exit(f'La Fábrica no contesta en {url}: {e.reason}')


def main() -> None:
    if len(sys.argv) != 3 or sys.argv[1] not in ('card', 'comprobar'):
        sys.exit(__doc__)
    if sys.argv[1] == 'card':
        with open(sys.argv[2], encoding='utf8') as f:
            try:
                card = json.load(f)
            except ValueError as e:
                sys.exit(f'{sys.argv[2]} no es JSON válido: {e}')
        r = pedir('/api/estilos/card', {'card': card})
        print(f"Card de «{card.get('title')}» guardada ({r['id']}). Ya sale en el inicio de La Fábrica.")
        return
    r = pedir(f'/api/estilos/{sys.argv[2]}/comprobar', {})
    if not r['fallas'] and not r['riesgos']:
        print('Cumple todo lo que La Fábrica comprueba sola. Repasa a mano solo los requisitos de ESTILO.md sin «(La Fábrica)».')
        return
    for f in r['fallas']:
        print(f"- Requisito {f['id']}: {f['texto']}")
    for x in r['riesgos']:
        print(f'- Lo aprobaría una persona: {x}')
    if r['fallas']:
        sys.exit(1)


if __name__ == '__main__':
    main()
