# Heróis gerados no PixelLab

Scripts para gerar a arte própria dos heróis pela API v2 do [PixelLab](https://www.pixellab.ai) e montar a
folha no formato do jogo (`client/src/gfx/characterSheet.ts`). Precisam de Python com Pillow e de um token:
`PIXELLAB_TOKEN` ou o MCP `pixellab` configurado no Claude Code para este projeto.

**Estilo (provisório, 24/11/2026):** os heróis gerados ficam mais detalhados que o pacote (pixel 1× contra 2×,
mais cores), de propósito, e ganham o **contorno do pacote** na montagem (`assemble.py`; `--sem-contorno` tira).
Guarde sempre os quadros como vieram em `client/arte/pixellab/<herói>/` (fora do jogo), para poder mudar o
estilo depois sem gerar de novo.

Há dois caminhos. O **A** é o mais simples, mas o gerador de personagem parte de um boneco humano: para quem não
tem corpo de gente (sereia, bicho sentado, monstro) ele "humaniza" (a Naia saiu humana 3 vezes). O **B** acerta
a frente numa imagem e gira, e o personagem sai do jeito que a frente está.

## Caminho B: frente primeiro e rotação (Naia criatura, uns 8 créditos)

1. **Frente** (1 por tentativa): `python image.py frente.json trabalho/naia/frente.png` com o corpo do pixflux
   (`description` começando por "game character sprite, front view:", `image_size` 44×44 para o boneco sair da
   altura dos outros, `view: "low top-down"`, `direction: "south"`, `outline`/`shading`/`detail` da receita e
   `no_background: true`). Repita até gostar; para mudar o tamanho sem perder o desenho, use a anterior como
   `init_image` (ampliada) com `init_image_strength` 300.
2. **Rotação** (1): `python rotate.py trabalho/naia/frente.png trabalho/naia/pose <descrição curta>` →
   `images_south|east|north|west.png` combinando com a frente. Gerar cada vista à parte (pixflux ou bitforge com
   estilo) sai **outra criatura**: não vale a pena.
3. **Andar e ataque** (1 por direção): `python textanim.py trabalho/naia/pose/images_south.png 6 trabalho/naia/walk/south <ação>`
   (depois `east` e `north`; ataque com 4 quadros em `trabalho/naia/attack/<dir>`). Não use o `animate-character`
   aqui: o personagem criado com as 4 poses prontas fica "pendente" na conta e não anima.
4. **Folha e retrato**: passos 4 e 5 do caminho A (o retrato pode precisar de `dx dy`: `portrait.py frente.png saida.png -4 4`;
   cabeça grande que não cabe em 19 px: `--1x`, recorte 38×38 sem ampliar).

Para ficar do jeito do jogo, a frente precisa pedir **"cute chibi cartoon, not realistic"**, "big round head bigger
than its body" e "short fat body": sem isso a cobra do Switch saiu alta e realista três vezes. Canvas de 40–44 px
deixa o boneco com 32–36 px, a altura dos outros.

## Caminho A: personagem direto (Nyx, uns 7–8 créditos por herói)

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
6. Copie os quadros como vieram (pose, `walk/`, `attack/`) e os pedidos para `client/arte/pixellab/<herói>/`
   e anote em `public/assets/proprios/CREDITOS.md` as descrições e os ids.

O plano grátis só aceita **uma direção por chamada** (o `anim.py` já manda uma por vez). `pl.py balance` mostra o saldo.
Na primeira conta de teste, `create-character` passou a responder HTTP 402 depois de 6 personagens criados, com
18 gerações sobrando (apagar personagens não liberou); os outros endpoints não foram testados nessa hora.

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
