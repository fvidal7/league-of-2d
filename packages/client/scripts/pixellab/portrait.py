"""Retrato 38×38: recorte 19×19 da cabeça na pose de frente, ampliado 2×, em fundo escuro.

portrait.py <images_south.png> <saida.png> [dx] [dy]   dx/dy deslocam o recorte (ex.: um cajado puxa o centro).
"""
import sys
from PIL import Image

im = Image.open(sys.argv[1]).convert("RGBA")
dx = int(sys.argv[3]) if len(sys.argv) > 3 else 0
dy = int(sys.argv[4]) if len(sys.argv) > 4 else 0
top = im.getbbox()[1]
# Centro da cabeça: a mediana das colunas com desenho nas linhas de cima do boneco.
xs = sorted(x for x in range(im.width) for y in range(top + 2, top + 10) if im.getpixel((x, y))[3] > 0)
cx = xs[len(xs) // 2]
crop = im.crop((cx - 10 + dx, top - 1 + dy, cx + 9 + dx, top + 18 + dy))
bg = Image.new("RGBA", crop.size, (24, 30, 38, 255))
bg.alpha_composite(crop)
bg.resize((38, 38), Image.NEAREST).save(sys.argv[2])
print(sys.argv[2])
