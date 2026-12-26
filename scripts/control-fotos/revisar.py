"""Mira las fotos de las publicaciones y separa los carteles y logos propios y las que tienen datos de contacto. No cambia nada.

  python3 scripts/control-fotos/revisar.py fotos.json vistas.json informe.json [--leer 2000]

1. Cada foto nueva se compara con las imágenes propias ya conocidas (huella de la imagen y color): rápido, sin lector de texto.
2. De las que no coinciden, hasta --leer fotos por corrida pasan por el lector de texto, con la misma regla del publicador
   (hermes-monitor/limpiar_tapa.py). Las que quedan sin leer se cuentan en el informe y siguen en la corrida siguiente.
"""
import io, json, os, sys, tempfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

# Imágenes propias, miradas una por una en Mercado Libre el 25/12/2026.
PROPIAS = {
    '730080-MLU71032091123_082023': 'cartel_con_direccion', '748758-MLU72777315951_112023': 'cartel_con_direccion', '698103-MLU71032125231_082023': 'cartel_con_direccion',
    '828445-MLU70995586134_082023': 'cartel_de_embalaje', '655019-MLU72777020939_112023': 'cartel_de_embalaje', '627803-MLU71032125235_082023': 'cartel_de_embalaje',
    '621191-MLU71032131647_082023': 'logo_propio', '865236-MLU70995272916_082023': 'logo_propio', '861727-MLU91901316600_092025': 'logo_propio', '690604-MLU91901476104_092025': 'logo_propio',
    '874152-MLU72777315961_112023': 'logo_propio', '784201-MLU72777020941_112023': 'logo_propio', '764164-MLU72777315979_112023': 'logo_propio',
}
NO_ES_CONTACTO = ('cartel_de_embalaje', 'logo_propio', 'etiqueta_mercado_libre')

def huella(im):
    g = list(im.convert('L').resize((17, 16), Image.LANCZOS).tobytes())
    bits = sum(1 << (y * 16 + x) for y in range(16) for x in range(16) if g[y * 17 + x] > g[y * 17 + x + 1] + 2)
    return bits, im.convert('RGB').resize((4, 4), Image.LANCZOS).tobytes()

def igual(a, b):
    return bin(a[0] ^ b[0]).count('1') <= 26 and sum(abs(x - y) for x, y in zip(a[1], b[1])) / len(a[1]) <= 14

def bajar(pid, tam='O'):
    req = urllib.request.Request(f'https://http2.mlstatic.com/D_{pid}-{tam}.jpg', headers={'User-Agent': 'control-fotos'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return Image.open(io.BytesIO(r.read())).convert('RGB')

def clasificar(im, refs):
    h = huella(im)
    return next((que for ref, que in refs if igual(h, ref)), None)

def leer_texto(im):
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'hermes-monitor'))
    from limpiar_tapa import leer, motivo
    fd, ruta = tempfile.mkstemp(suffix='.png'); os.close(fd)
    try:
        im.save(ruta)
        return motivo(' '.join(p['t'] for p in leer(ruta)))
    finally:
        os.remove(ruta)

def informe(items, vistas):
    """vistas: {foto: motivo | '' (sin problema) | None (todavía sin leer el texto)}. Función pura."""
    casos = []
    for it in items:
        malas = {f: vistas[f] for f in it['fotos'] if vistas.get(f)}
        if not malas:
            continue
        quedan = [f for f in it['fotos'] if f not in malas]
        casos.append({'id': it['id'], 'titulo': it['titulo'], 'link': it['link'], 'catalogo': it['catalogo'], 'motivos': sorted(set(malas.values())),
                      'urgente': any(m not in NO_ES_CONTACTO for m in malas.values()), 'sacar': list(malas), 'quedan': quedan, 'necesita_foto': not quedan})
    return sorted(casos, key=lambda c: (not c['urgente'], not c['necesita_foto'], c['id']))

def main():
    items = json.load(open(sys.argv[1]))
    vistas = json.load(open(sys.argv[2])) if os.path.exists(sys.argv[2]) else {}
    tope = int(sys.argv[sys.argv.index('--leer') + 1]) if '--leer' in sys.argv else 2000
    refs = [(huella(bajar(p)), que) for p, que in PROPIAS.items()]
    fotos = list(dict.fromkeys(f for it in items for f in it['fotos']))
    nuevas, fallas = [f for f in fotos if f not in vistas], []

    def mirar(f):
        try: return f, clasificar(bajar(f), refs)
        except Exception: return f, 'FALLA'
    def texto(f):
        try: return f, leer_texto(bajar(f)) or ''
        except Exception: return f, 'FALLA'
    with ThreadPoolExecutor(12) as ex:
        for f, que in ex.map(mirar, nuevas):
            fallas.append(f) if que == 'FALLA' else vistas.__setitem__(f, que)
    por_leer = [f for f in fotos if f in vistas and vistas[f] is None]
    with ThreadPoolExecutor(4) as ex:
        for f, que in ex.map(texto, por_leer[:tope]):
            fallas.append(f) if que == 'FALLA' else vistas.__setitem__(f, que)
    vigentes = set(fotos)
    json.dump({f: v for f, v in vistas.items() if f in vigentes}, open(sys.argv[2], 'w'))
    casos = informe(items, vistas)
    cuenta = {}
    for c in casos:
        for m in c['motivos']: cuenta[m] = cuenta.get(m, 0) + 1
    resumen = {'publicaciones': len(items), 'fotos': len(fotos), 'con_algo_para_sacar': len(casos), 'urgentes': sum(c['urgente'] for c in casos), 'sin_foto_del_libro': sum(c['necesita_foto'] for c in casos),
               'por_motivo': cuenta, 'fotos_sin_leer_texto': sum(1 for f in fotos if vistas.get(f, 0) is None), 'fotos_que_no_bajaron': len(set(fallas))}
    json.dump({'resumen': resumen, 'casos': casos}, open(sys.argv[3], 'w'), ensure_ascii=False, indent=1)
    print(json.dumps(resumen, ensure_ascii=False))
    if len(set(fallas)) > 0.05 * len(fotos):
        raise SystemExit('lectura_incompleta: demasiadas fotos no bajaron')

if __name__ == '__main__':
    main()
