# Arte própria

Arte feita para o jogo (não vem do Ninja Adventure). O formato de cada folha fica em
`client/src/gfx/characterSheet.ts` (`OWN_HERO_SHEETS`); os scripts e a receita para gerar, em
`client/scripts/pixellab/`.

## Nyx (`heroes/coruja.png`, `heroes/coruja_face.png`)

- Gerada no PixelLab (API v2) em 23/11/2026, na 4ª tentativa (v1 garota de capuz, v2 coruja esguia, v3 coruja
  redonda e fofa).
- Personagem `250c21fd-8733-4c87-a83e-edb90d2c9f7b` (4 direções, boneco de 32 px, quadro 48, proporções custom:
  cabeça 1,4, braços 1,0, pernas 0,5, ombros 1,4, quadril 1,5). Descrição: "menacing round owl assassin
  creature, chubby egg-shaped feathered body in a low crouched predatory stance, big round owl head, angry
  narrowed glowing amber eyes under sharp V-shaped feather brows, short hooked beak, two pointed feather ear
  tufts, dark midnight blue plumage with a cream speckled belly, both wings spread wide open to the sides like
  blades with long sharp steel-grey feather tips, big curved sharp talons, real bird, not human, no human face,
  no clothes, bold black outline".
- Andar (animação `b2c18450-acbf-4c0a-9121-589ccce3c6cd`, v3, 6 quadros + o parado; sul, leste e norte): "owl
  walking forward with small quick hops on its short legs, body bobbing up and down, folded wings flapping
  slightly at the sides". Oeste = leste espelhado.
- Ataque (animação `102d1bd9-33af-42e1-b02e-2c13dd5cc086`, v3, 4 quadros; sul, leste e norte): "quick fierce
  attack: the owl spreads both wings wide open and lunges forward slashing with its sharp blade-like wing
  feathers and talons, then folds back to standing". Oeste = leste espelhado.
- Retrato: recorte da cabeça na pose de frente (`scripts/pixellab/portrait.py`).

## Naia (`heroes/guardia.png`, `heroes/guardia_face.png`)

- Gerada no [PixelLab](https://www.pixellab.ai) (API v2) em 23/11/2026, conta do dono do projeto. Antes de uso
  comercial, conferir os termos de uso do PixelLab.
- Personagem `f69fe11f-d592-4df9-8dc2-cd2739a31534` (4 direções, boneco de 32 px, visão "low top-down",
  proporções custom: cabeça 1,7, pernas 0,6, braços 0,8). Descrição: "super deformed chibi mermaid sea priestess
  with a very big head and a short body, big expressive eyes, long wavy lavender hair, small golden seashell
  tiara, seashell top, turquoise fish tail instead of legs with a pale aqua tail fin, holding a driftwood staff
  with a large floating water bubble orb at the top, resting on a small puddle of blue water".
- Andar (animação `3b87a887-b66a-4915-b964-d7dc13ac9e2c`, modo v3, 6 quadros + o parado): "gliding forward on
  her small puddle of water, fish tail swaying side to side, hair gently flowing, staff held still, no legs".
- Ataque (animação `a4d92c0e-fbe8-4f3f-93e4-6f41aa691f71`, modo v3, 4 quadros): "quick magic attack: she swings
  her staff forward and the water bubble orb on top flashes bright and shoots a small splash of water forward,
  then returns to standing". O ataque para a esquerda é o da direita espelhado.
- Folha: quadros de 56 px; colunas baixo, cima, esquerda, direita; linhas 0–6 andar, 7–10 ataque; o desenho
  desce até 1 px da borda de baixo.
- Retrato: recorte 19×19 da cabeça na pose de frente, ampliado 2× (38×38).
