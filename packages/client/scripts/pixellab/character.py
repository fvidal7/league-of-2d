"""Cria um personagem em 4 direções e grava as poses paradas.

character.py <corpo.json> <pasta>   Grava <pasta>/images_<dir>.png e <pasta>/resposta.json (com o character_id).
O corpo é o de POST /create-character-with-4-directions (ver README.md para a receita).
"""
import json
import subprocess
import sys
from pathlib import Path

here = Path(__file__).parent
body, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
resp = out / "resposta.json"
r = subprocess.run([sys.executable, "-I", str(here / "pl.py"), "post", "/create-character-with-4-directions", str(body), str(resp)])
if r.returncode != 0:
    sys.exit(1)
res = json.loads(resp.read_text(encoding="utf-8"))
print("personagem", res["character_id"])
subprocess.run([sys.executable, "-I", str(here / "pl.py"), "job", res["background_job_id"], str(out)])
