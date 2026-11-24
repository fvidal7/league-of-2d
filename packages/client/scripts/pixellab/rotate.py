"""Desenha as outras direções a partir da pose de frente (POST /generate-8-rotations-v3), mantendo o personagem.

rotate.py <frente.png> <pasta> <descrição...>
Grava as 8 direções (images_00..07, em sentido horário a partir do sul) e copia as 4 do jogo para
<pasta>/images_south|east|north|west.png. A frente volta igual à enviada.
"""
import base64
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

here = Path(__file__).parent
front, out = Path(sys.argv[1]), Path(sys.argv[2])
body = {
    "first_frame": {"type": "base64", "base64": base64.b64encode(front.read_bytes()).decode()},
    "first_frame_direction": "south",
    "description": " ".join(sys.argv[3:]),
    "no_background": True,
}
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    req, resp = Path(tmp) / "pedido.json", Path(tmp) / "resposta.json"
    req.write_text(json.dumps(body), encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", str(here / "pl.py"), "post", "/generate-8-rotations-v3", str(req), str(resp)])
    if r.returncode != 0:
        sys.exit(1)
    job = json.loads(resp.read_text(encoding="utf-8"))["background_job_id"]
subprocess.run([sys.executable, "-I", str(here / "pl.py"), "job", job, str(out)])
# Ordem das 8: sul, sudeste, leste, nordeste, norte, noroeste, oeste, sudoeste.
for name, i in (("south", 0), ("east", 2), ("north", 4), ("west", 6)):
    src = out / f"images_{i:02d}.png"
    if src.exists():
        shutil.copy(src, out / f"images_{name}.png")
