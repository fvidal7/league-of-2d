"""Anima uma pose a partir da imagem (POST /animate-with-text-v3), sem precisar de personagem na conta.

textanim.py <pose.png> <quadros> <pasta> <ação...>
Grava <pasta>/images_NN.png. Use para poses que vieram de rotação (generate-8-rotations-v3): o personagem criado
com as 4 poses prontas fica "pendente" na conta e não anima pelo animate-character.
"""
import base64
import json
import subprocess
import sys
import tempfile
from pathlib import Path

here = Path(__file__).parent
pose, frames, out = Path(sys.argv[1]), int(sys.argv[2]), Path(sys.argv[3])
action = " ".join(sys.argv[4:])
body = {
    "first_frame": {"type": "base64", "base64": base64.b64encode(pose.read_bytes()).decode()},
    "action": action,
    "frame_count": frames,
    "no_background": True,
}
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    req, resp = Path(tmp) / "pedido.json", out / "_resposta.json"
    req.write_text(json.dumps(body), encoding="utf-8")
    r = subprocess.run([sys.executable, "-I", str(here / "pl.py"), "post", "/animate-with-text-v3", str(req), str(resp)])
    if r.returncode != 0:
        sys.exit(1)
job = json.loads(resp.read_text(encoding="utf-8"))["background_job_id"]
subprocess.run([sys.executable, "-I", str(here / "pl.py"), "job", job, str(out)])
