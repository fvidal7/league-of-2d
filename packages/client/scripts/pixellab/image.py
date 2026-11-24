"""Gera uma imagem (pose de frente) e grava em PNG.

image.py <corpo.json> <saida.png> [endpoint]   endpoint: /create-image-pixflux (padrão) ou /create-image-bitforge.
O corpo é o do endpoint (description, image_size, view, direction, outline, shading, detail, no_background...).
"""
import base64
import json
import subprocess
import sys
import tempfile
from pathlib import Path

here = Path(__file__).parent
body, out = Path(sys.argv[1]), Path(sys.argv[2])
endpoint = sys.argv[3] if len(sys.argv) > 3 else "/create-image-pixflux"
with tempfile.TemporaryDirectory() as tmp:
    resp = Path(tmp) / "resposta.json"
    r = subprocess.run([sys.executable, "-I", str(here / "pl.py"), "post", endpoint, str(body), str(resp)])
    if r.returncode != 0:
        sys.exit(1)
    b = json.loads(resp.read_text(encoding="utf-8"))["image"]["base64"]
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(base64.b64decode(b.split(",")[-1]))
print("gravado", out)
