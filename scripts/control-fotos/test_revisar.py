import unittest
from PIL import Image, ImageDraw
from revisar import clasificar, huella, igual, informe

def dibujo(barras, color, lado=500):
    im = Image.new('RGB', (lado, lado), 'white'); d = ImageDraw.Draw(im)
    for i, (a, b) in enumerate(barras):
        d.rectangle([a * lado, .1 * i * lado, b * lado, .1 * (i + 1) * lado], fill=color)
    return im

A = [(.1, .5), (.3, .9), (.0, .2), (.5, .7), (.1, .9), (.4, .6), (.2, .3), (.6, .9)]
B = [(.6, .9), (.0, .3), (.4, .8), (.1, .2), (.7, .9), (.0, .5), (.3, .4), (.1, .6)]

class Control(unittest.TestCase):
    def test_reconoce_la_misma_imagen_en_otro_tamano(self):
        self.assertTrue(igual(huella(dibujo(A, 'purple')), huella(dibujo(A, 'purple', 240))))
        self.assertEqual(clasificar(dibujo(A, 'purple', 300), [(huella(dibujo(A, 'purple')), 'logo_propio')]), 'logo_propio')
    def test_no_confunde_otra_imagen(self):
        self.assertFalse(igual(huella(dibujo(A, 'purple')), huella(dibujo(B, 'purple'))))
    def test_informe(self):
        it = lambda i, fotos, cat=False: {'id': i, 'titulo': 't', 'link': 'l', 'catalogo': cat, 'fotos': fotos}
        casos = informe([it('1', ['tapa', 'logo']), it('2', ['dir']), it('3', ['tapa']), it('4', ['sin_leer']), it('5', ['tapa', 'dir'])],
                        {'tapa': '', 'logo': 'logo_propio', 'dir': 'cartel_con_direccion', 'sin_leer': None})
        self.assertEqual([c['id'] for c in casos], ['2', '5', '1'])
        self.assertTrue(casos[0]['necesita_foto'] and casos[0]['urgente'])
        self.assertEqual((casos[1]['sacar'], casos[1]['quedan']), (['dir'], ['tapa']))
        self.assertFalse(casos[2]['urgente'])

if __name__ == '__main__':
    unittest.main()
