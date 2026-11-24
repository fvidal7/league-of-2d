"""Monta a folha do jogo a partir dos quadros do PixelLab.

assemble.py <pasta do herói> <saida.png> [--espelhar-ataque] [--sem-contorno]
Lê <pasta>/walk/<dir>/images_NN.png e <pasta>/attack/<dir>/images_NN.png.
Colunas: baixo (south), cima (north), esquerda (west), direita (east). Primeiro as linhas do andar (todos os
quadros; o 0 é o parado), depois as do ataque (sem o quadro 0, que é o parado). A esquerda que não foi gerada
(ou o ataque com --espelhar-ataque) é a direita espelhada. Cada direção desce até os pés ficarem 1 px acima
da borda.
Estilo: a borda de fora do boneco vira o contorno dos personagens do pacote (OUTLINE), para os heróis gerados
(mais detalhados que o pacote, de propósito) terem o mesmo contorno que o resto do jogo. Pedaços soltos
pequenos (respingos, faíscas) ficam como estão.
Imprime o que vai em OWN_HERO_SHEETS (quadro, quadros de andar e ataque, folga no topo).
"""
import sys
from pathlib import Path
from PIL import Image, ImageOps

root, out = Path(sys.argv[1]), Path(sys.argv[2])
mirror_attack = "--espelhar-ataque" in sys.argv
with_outline = "--sem-contorno" not in sys.argv
COLS = ["south", "north", "west", "east"]
# Contorno dos personagens do Ninja Adventure e tamanho mínimo (px) de um pedaço para ganhar contorno.
OUTLINE = (20, 27, 27, 255)
MIN_PIECE = 25
NEIGHBORS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def pack_outline(im):
    """Pinta com OUTLINE a borda de fora (pixel opaco ao lado de transparente) de cada pedaço grande."""
    im = im.copy()
    px = im.load()
    w, h = im.size
    seen = set()
    for sy in range(h):
        for sx in range(w):
            if (sx, sy) in seen or px[sx, sy][3] == 0:
                continue
            piece, stack = [], [(sx, sy)]
            seen.add((sx, sy))
            while stack:
                x, y = stack.pop()
                piece.append((x, y))
                for dx, dy in NEIGHBORS:
                    n = (x + dx, y + dy)
                    if 0 <= n[0] < w and 0 <= n[1] < h and n not in seen and px[n][3] > 0:
                        seen.add(n)
                        stack.append(n)
            if len(piece) < MIN_PIECE:
                continue
            edge = [(x, y) for x, y in piece if any(
                not (0 <= x + dx < w and 0 <= y + dy < h) or px[x + dx, y + dy][3] == 0 for dx, dy in NEIGHBORS)]
            for p in edge:
                px[p] = OUTLINE
    return im


def frames(kind, d):
    ims = [Image.open(p).convert("RGBA") for p in sorted((root / kind / d).glob("images_*.png"))]
    return [pack_outline(im) for im in ims] if with_outline else ims


def directions(kind, skip_first, force_mirror):
    res = {}
    for d in ("south", "north", "east", "west"):
        f = frames(kind, d)
        res[d] = f[1:] if skip_first and f else f
    if force_mirror or not res["west"]:
        res["west"] = [ImageOps.mirror(f) for f in res["east"]]
    return res


walk = directions("walk", False, False)
attack = directions("attack", True, mirror_attack)
nw, na = len(walk["south"]), len(attack["south"])
F = walk["south"][0].width
rows = [[walk[d][i] for d in COLS] for i in range(nw)] + [[attack[d][i] for d in COLS] for i in range(na)]
# Pés de cada direção (coluna) separados: a pose de uma direção pode vir de outra fonte (uma referência) e ter
# a base em outra altura; alinhar por coluna evita o boneco "pular" ao virar. Dentro da coluna, os quadros
# descem juntos, para o balanço do andar continuar.
shifts = [(F - 1) - max(rows[i][x].getbbox()[3] for i in range(nw)) for x in range(4)]
sheet = Image.new("RGBA", (F * 4, F * len(rows)), (0, 0, 0, 0))
for y, r in enumerate(rows):
    for x, f in enumerate(r):
        # Cada quadro desce dentro do próprio espaço (o que passa da borda de baixo é cortado).
        shift = shifts[x]
        cell = Image.new("RGBA", (F, F), (0, 0, 0, 0))
        cell.alpha_composite(f.crop((0, 0, F, F - shift)), (0, shift))
        sheet.alpha_composite(cell, (x * F, y * F))
top = min(sheet.crop((x * F, y * F, x * F + F, y * F + F)).getbbox()[1] for y in range(nw) for x in range(4))
out.parent.mkdir(parents=True, exist_ok=True)
sheet.save(out)
print(out, sheet.size)
print(f"frame: {F}, walk: {{ row: 0, frames: {nw} }}, attack: {{ row: {nw}, frames: {na} }}, headroom: {top}")
