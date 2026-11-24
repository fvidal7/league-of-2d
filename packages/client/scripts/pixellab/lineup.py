"""Fila de bonecos na escala do jogo (pacote 16 px a 2×, arte própria a 1×), ampliada Z×, pés alinhados.

lineup.py <saida.png> <Z> <item>...   item = arquivo:quadro:col:linha[:pacote]
"""
import sys
from PIL import Image

out, Z = sys.argv[1], int(sys.argv[2])
cells = []
for item in sys.argv[3:]:
    # Divide pela direita (o caminho pode ter "C:"); ":p" no fim marca folha do pacote (16 px, ampliada 2×).
    pack = item.endswith(":p")
    parts = (item[:-2] if pack else item).rsplit(":", 3)
    path, size, col, row = parts[0], int(parts[1]), int(parts[2]), int(parts[3])
    im = Image.open(path).convert("RGBA").crop((col * size, row * size, col * size + size, row * size + size))
    if pack:
        im = im.resize((size * 2, size * 2), Image.NEAREST)
    box = im.getbbox()
    cells.append(im.crop((box[0], 0, box[2], box[3])))
H = max(c.height for c in cells)
W = sum(c.width for c in cells) + 8 * (len(cells) + 1)
bg = Image.new("RGBA", (W, H + 8), (96, 140, 70, 255))
x = 8
for c in cells:
    bg.alpha_composite(c, (x, H + 4 - c.height))
    x += c.width + 8
bg.resize((bg.width * Z, bg.height * Z), Image.NEAREST).save(out)
print(out)
