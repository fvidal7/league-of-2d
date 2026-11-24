"""Monta a folha do jogo a partir dos quadros do PixelLab.

assemble.py <pasta do herói> <saida.png> [--espelhar-ataque]
Lê <pasta>/walk/<dir>/images_NN.png e <pasta>/attack/<dir>/images_NN.png.
Colunas: baixo (south), cima (north), esquerda (west), direita (east). Primeiro as linhas do andar (todos os
quadros; o 0 é o parado), depois as do ataque (sem o quadro 0, que é o parado). A esquerda que não foi gerada
(ou o ataque com --espelhar-ataque) é a direita espelhada. Cada direção desce até os pés ficarem 1 px acima
da borda.
Imprime o que vai em OWN_HERO_SHEETS (quadro, quadros de andar e ataque, folga no topo).
"""
import sys
from pathlib import Path
from PIL import Image, ImageOps

root, out = Path(sys.argv[1]), Path(sys.argv[2])
mirror_attack = "--espelhar-ataque" in sys.argv
COLS = ["south", "north", "west", "east"]


def frames(kind, d):
    return [Image.open(p).convert("RGBA") for p in sorted((root / kind / d).glob("images_*.png"))]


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
