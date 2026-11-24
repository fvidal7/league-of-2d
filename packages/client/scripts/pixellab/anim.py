"""Anima um personagem do PixelLab uma direção por vez (o plano grátis só roda 1 por vez).

anim.py <corpo.json> <pasta de saída> <dir>...
O corpo é o de POST /animate-character sem "directions". As direções entram todas na mesma animação (o
animation_group_id da primeira vai nas seguintes). Grava <pasta>/<dir>/images_NN.png.
"""
import json
import subprocess
import sys
from pathlib import Path

here = Path(__file__).parent
body_path, out = Path(sys.argv[1]), Path(sys.argv[2])
body = json.loads(body_path.read_text(encoding="utf-8-sig"))
out.mkdir(parents=True, exist_ok=True)
tmp = out / "_pedido.json"
for d in sys.argv[3:]:
    body["directions"] = [d]
    tmp.write_text(json.dumps(body), encoding="utf-8")
    resp = out / f"_resposta_{d}.json"
    r = subprocess.run([sys.executable, "-I", str(here / "pl.py"), "post", "/animate-character", str(tmp), str(resp)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print(d, "ERRO", r.stdout, r.stderr)
        sys.exit(1)
    res = json.loads(resp.read_text(encoding="utf-8"))
    body.setdefault("animation_group_id", res.get("animation_group_id"))
    print(d, "grupo", res.get("animation_group_id"))
    j = subprocess.run([sys.executable, "-I", str(here / "pl.py"), "job", res["background_job_ids"][0], str(out / d)],
                       capture_output=True, text=True)
    print(d, j.stdout.splitlines()[0] if j.stdout else j.stderr, "| quadros:", len(list((out / d).glob("images_*.png"))))
