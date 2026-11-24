"""Cliente mínimo da API v2 do PixelLab (https://api.pixellab.ai/v2).

O token vem de PIXELLAB_TOKEN ou, se não houver, da configuração do MCP "pixellab" deste projeto no Claude Code
(~/.claude.json). Ele nunca é impresso.

Uso:
  pl.py balance
  pl.py post <endpoint> <corpo.json> [resposta.json]   POST; imprime a resposta sem os base64
  pl.py get <caminho> [resposta.json]
  pl.py job <job_id> <pasta>                           espera o job e grava as imagens em PNG
  pl.py delete <character_id>                          apaga de vez um personagem da conta
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.pixellab.ai/v2"
REPO = Path(__file__).resolve().parents[4]


def token() -> str:
    env = os.environ.get("PIXELLAB_TOKEN")
    if env:
        return env
    cfg = json.loads((Path.home() / ".claude.json").read_text(encoding="utf-8"))
    header = cfg["projects"][REPO.as_posix()]["mcpServers"]["pixellab"]["headers"]["Authorization"]
    return header.split(" ", 1)[1]


def call(method: str, path: str, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header("Authorization", "Bearer " + token())
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read().decode(errors="replace")[:2000])
        sys.exit(1)


def short(obj):
    """Resposta sem os base64 (só o tamanho), para imprimir."""
    if isinstance(obj, dict):
        return {k: (f"<{len(v)} chars>" if k == "base64" and isinstance(v, str) else short(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [short(x) for x in obj]
    return obj


def save_images(obj, folder: Path, prefix=""):
    """Grava todo {"base64": ...} encontrado, com o nome do caminho até ele (pula as versões "quantized")."""
    if isinstance(obj, dict):
        b = obj.get("base64")
        if isinstance(b, str):
            if "," in b[:40]:
                b = b.split(",", 1)[1]
            folder.mkdir(parents=True, exist_ok=True)
            p = folder / ((prefix or "img") + ".png")
            p.write_bytes(base64.b64decode(b))
            print("gravado", p)
            return
        for k, v in obj.items():
            if k.startswith("quantized"):
                continue
            save_images(v, folder, f"{prefix}_{k}" if prefix else k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            save_images(v, folder, f"{prefix}_{i:02d}" if prefix else f"{i:02d}")


def main():
    cmd = sys.argv[1]
    if cmd == "balance":
        print(json.dumps(call("GET", "/balance"), indent=1))
    elif cmd == "post":
        body = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8-sig"))
        res = call("POST", sys.argv[2], body)
        if len(sys.argv) > 4:
            Path(sys.argv[4]).write_text(json.dumps(res), encoding="utf-8")
        print(json.dumps(short(res), indent=1))
    elif cmd == "get":
        res = call("GET", sys.argv[2])
        if len(sys.argv) > 3:
            Path(sys.argv[3]).write_text(json.dumps(res), encoding="utf-8")
        print(json.dumps(short(res), indent=1)[:4000])
    elif cmd == "delete":
        # Apaga de vez um personagem da conta (e as animações dele).
        print(json.dumps(short(call("DELETE", f"/characters/{sys.argv[2]}")), indent=1))
    elif cmd == "job":
        folder = Path(sys.argv[3])
        for _ in range(120):
            res = call("GET", f"/background-jobs/{sys.argv[2]}")
            if res["status"] not in ("processing", "pending", "running"):
                break
            time.sleep(5)
        print("status:", res["status"], "| uso:", json.dumps(res.get("usage")))
        if res["status"] == "completed":
            save_images(res.get("last_response") or {}, folder)
        else:
            print(json.dumps(short(res.get("last_response")), indent=1)[:2000])


if __name__ == "__main__":
    main()
