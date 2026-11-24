"""Retrato 38×38 recortado da pose de frente, em fundo escuro.

portrait.py <images_south.png> <saida.png> [dx] [dy] [--1x]
Padrão: recorte 19×19 da cabeça ampliado 2×. Com --1x: recorte 38×38 sem ampliar (para cabeças grandes, que não
cabem em 19 px). dx/dy deslocam o recorte (ex.: um cajado ou a cauda puxam o centro).
"""
import sys
from PIL import Image

args = [a for a in sys.argv[1:] if a != "--1x"]
one_x = "--1x" in sys.argv
im = Image.open(args[0]).convert("RGBA")
dx = int(args[2]) if len(args) > 2 else 0
dy = int(args[3]) if len(args) > 3 else 0
top = im.getbbox()[1]
# Centro da cabeça: a mediana das colunas com desenho nas linhas de cima do boneco.
xs = sorted(x for x in range(im.width) for y in range(top + 2, top + 10) if im.getpixel((x, y))[3] > 0)
cx = xs[len(xs) // 2]
half = 19 if one_x else 10
side = 38 if one_x else 19
box = (cx - half + dx, top - 1 + dy, cx - half + dx + side, top - 1 + dy + side)
bg = Image.new("RGBA", (side, side), (24, 30, 38, 255))
bg.alpha_composite(im.crop(box))
(bg if one_x else bg.resize((38, 38), Image.NEAREST)).save(args[1])
print(args[1])
