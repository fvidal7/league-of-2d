"""
Gera public/assets/fonts/PixelDigits.ttf: só os algarismos 0–9, desenhados à mão numa grade de
5×7 pixels, para substituir os da Pixelify Sans (o 5 dela parece um S e o 2 confunde no celular).

Mesma grade e métricas da Pixelify (1000 unidades por em, pixel de ~92 unidades, 7 pixels de altura
a partir de y = -12, avanço 586), então os algarismos se misturam ao texto dela sem pular. Todos com
a mesma largura (tabulares), para o ouro e os relógios não tremerem quando mudam.

O index.html carrega este arquivo com a mesma família "PixelifySans" e `unicode-range` só dos
algarismos. Rodar de novo depois de mexer no desenho:

    python packages/client/scripts/gen-digits-font.py

(precisa do fontTools: `pip install fonttools`).
"""

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

DIGITS = {
    "zero": [
        ".###.",
        "#...#",
        "#...#",
        "#...#",
        "#...#",
        "#...#",
        ".###.",
    ],
    "one": [
        "..#..",
        ".##..",
        "..#..",
        "..#..",
        "..#..",
        "..#..",
        ".###.",
    ],
    "two": [
        ".###.",
        "#...#",
        "....#",
        "...#.",
        "..#..",
        ".#...",
        "#####",
    ],
    "three": [
        ".###.",
        "#...#",
        "....#",
        "..##.",
        "....#",
        "#...#",
        ".###.",
    ],
    "four": [
        "...#.",
        "..##.",
        ".#.#.",
        "#..#.",
        "#####",
        "...#.",
        "...#.",
    ],
    "five": [
        "#####",
        "#....",
        "####.",
        "....#",
        "....#",
        "#...#",
        ".###.",
    ],
    "six": [
        "..##.",
        ".#...",
        "#....",
        "####.",
        "#...#",
        "#...#",
        ".###.",
    ],
    "seven": [
        "#####",
        "....#",
        "...#.",
        "..#..",
        ".#...",
        ".#...",
        ".#...",
    ],
    "eight": [
        ".###.",
        "#...#",
        "#...#",
        ".###.",
        "#...#",
        "#...#",
        ".###.",
    ],
    "nine": [
        ".###.",
        "#...#",
        "#...#",
        ".####",
        "....#",
        "...#.",
        ".##..",
    ],
}

UPM = 1000
PIXEL = 92
LEFT = 63  # (586 - 5 × 92) / 2: algarismo no meio do avanço
BOTTOM = -12
ADVANCE = 586
ASCENT = 920
DESCENT = -280


def draw(rows: list[str]):
    pen = TTGlyphPen(None)
    for r, row in enumerate(rows):
        y0 = BOTTOM + (len(rows) - 1 - r) * PIXEL
        y1 = y0 + PIXEL
        c = 0
        while c < len(row):
            if row[c] != "#":
                c += 1
                continue
            start = c
            while c < len(row) and row[c] == "#":
                c += 1
            x0 = LEFT + start * PIXEL
            x1 = LEFT + c * PIXEL
            # Sentido horário: contorno de fora no TrueType.
            pen.moveTo((x0, y0))
            pen.lineTo((x0, y1))
            pen.lineTo((x1, y1))
            pen.lineTo((x1, y0))
            pen.closePath()
    return pen.glyph()


def main() -> None:
    order = [".notdef", *DIGITS]
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap({0x30 + i: name for i, name in enumerate(DIGITS)})
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    glyphs.update({name: draw(rows) for name, rows in DIGITS.items()})
    fb.setupGlyf(glyphs)
    # lsb = primeira coluna com pixel aceso.
    metrics = {".notdef": (ADVANCE, 0)}
    for name, rows in DIGITS.items():
        first = min(row.index("#") for row in rows if "#" in row)
        metrics[name] = (ADVANCE, LEFT + first * PIXEL)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT)
    fb.setupNameTable({"familyName": "PixelDigits", "styleName": "Regular"})
    fb.setupOS2(
        version=4,
        sTypoAscender=ASCENT,
        sTypoDescender=DESCENT,
        sTypoLineGap=0,
        usWinAscent=922,
        usWinDescent=289,
        fsSelection=0x40 | 0x80,  # REGULAR | USE_TYPO_METRICS
    )
    fb.setupPost()
    out = Path(__file__).resolve().parent.parent / "public" / "assets" / "fonts" / "PixelDigits.ttf"
    fb.save(str(out))
    print(f"gerado {out}")


if __name__ == "__main__":
    main()
