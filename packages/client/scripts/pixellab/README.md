# Heróis gerados no PixelLab

Scripts para gerar a arte própria dos heróis pela API v2 do [PixelLab](https://www.pixellab.ai) e montar a
folha no formato do jogo (`client/src/gfx/characterSheet.ts`). Precisam de Python com Pillow e de um token:
`PIXELLAB_TOKEN` ou o MCP `pixellab` configurado no Claude Code para este projeto.

## Passo a passo (uns 7–8 créditos por herói)

1. **Personagem** (1 crédito): escreva o corpo (ver *Receita*) e rode
   `python character.py naia.json trabalho/naia/pose` (a pasta `trabalho/` fica fora do git) → `images_south|east|north|west.png` (boneco 32 px,
   quadro 48) e o `character_id` em `resposta.json`. Compare com o jogo:
   `python lineup.py fila.png 4 trabalho/naia/pose/images_south.png:48:0:0 ../../public/assets/ninja/heroes/cavaleiro.png:16:0:0:p`.
2. **Andar** (1 por direção): corpo com `character_id`, `mode: "v3"`, `action_description` e `frame_count: 6`.
   Gere `south` primeiro para conferir, depois `east north`: `python anim.py andar.json trabalho/naia/walk south`.
   A esquerda (`west`) sai da direita espelhada.
3. **Ataque** (1 por direção): igual, com `frame_count: 4` e `keep_first_frame: false`, em `trabalho/naia/attack`.
4. **Folha**: `python assemble.py trabalho/naia ../../public/assets/proprios/heroes/<id>.png` (com
   `--espelhar-ataque` se o ataque da esquerda gerado sair ruim). Ele imprime o que vai em `OWN_HERO_SHEETS`
   (`frame`, `walk`, `attack`, `headroom`); `size` é `frame / 32`.
5. **Retrato**: `python portrait.py trabalho/naia/pose/images_south.png ../../public/assets/proprios/heroes/<id>_face.png`.
   Gerar retrato saiu pior (o gerador troca detalhes).
6. Anote em `public/assets/proprios/CREDITOS.md` as descrições e os ids.

O plano grátis só aceita **uma direção por chamada** (o `anim.py` já manda uma por vez). `pl.py balance` mostra o saldo.

## Receita (o que mudou da Nyx v1, humana, para a v4, aprovada)

- O elenco é variado (humanos, animais, humanoides, monstros): comece pelo **tipo de corpo** e diga o que ele
  não é ("real bird, not human, no human face, no hair, no clothes"). "Girl", "priestess" e afins viram humano.
- **Silhueta**: "short and wide egg-shaped body", "big round head merged with the body", "very short stubby
  legs". Sem isso sai alto e magro, um boneco humano.
- **Atitude** pelo rosto e pela postura: "angry narrowed glowing eyes under sharp V-shaped brows", "low crouched
  predatory stance". Asas "spread open" saem dobradas na pose parada, mas abrem no ataque.
- Sempre "bold black outline" na descrição e `outline: "single color black outline"`, `shading: "basic shading"`,
  `detail: "low detail"`, `view: "low top-down"`. Sem isso o contorno sai fraco.
- 2–3 cores nomeadas (base, barriga ou detalhe, destaque).
- Proporções custom: criatura `head_size 1.4, legs_length 0.5, shoulder_width 1.4, hip_width 1.5, arms_length 0.7–1.0`;
  humanoide chibi `head_size 1.7, legs_length 0.6, arms_length 0.8`.
- Animação sem pernas (sereia) ou com pulinhos (coruja): descreva o movimento em `action_description`
  ("gliding on her puddle, tail swaying", "small quick hops, body bobbing, wings flapping").
