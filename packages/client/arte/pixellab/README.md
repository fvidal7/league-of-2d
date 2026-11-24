# Fontes da arte gerada no PixelLab

Quadros **como vieram do PixelLab** (detalhados, sem o contorno do pacote nem outro tratamento) e os pedidos
que os geraram (as imagens enviadas viram `"<imagem>"` no JSON). Não vão para o jogo: a folha que o jogo usa
fica em `public/assets/proprios/heroes` e sai daqui pelo `scripts/pixellab/assemble.py`.

Guardamos as fontes porque o estilo ainda pode mudar (hoje: heróis detalhados com o contorno do pacote,
decisão provisória de 24/11/2026). Para refazer a folha de um herói:

```
python ../../scripts/pixellab/assemble.py naia ../../public/assets/proprios/heroes/guardia.png
python ../../scripts/pixellab/assemble.py naia saida.png --sem-contorno   # como veio, sem o contorno
```

| Pasta | O que é |
|---|---|
| `naia/` | Naia atual, criatura do mar (`frente.png` 44 px; `frente_32.png` a primeira; `pose/` as 8 direções da rotação, `images_00` = sul, sentido horário) |
| `nyx/` | Nyx coruja (`pose/` as 4 direções do personagem) |
| `naia-sereia/` | Primeira Naia própria, sereia humana (no jogo até o commit `fc653c9`) |
| `switch/` | Switch atual, cobrinha camuflada (`frente.png`, `pose/` com as 8 direções da rotação); `frente_a/b/c.png` as frentes descartadas |

Em cada herói: `walk/<direção>/images_NN.png` (o 00 é a pose parada) e `attack/<direção>/images_NN.png` (o 00
também; a montagem pula ele). Sem `west`, a montagem espelha o `east`.
