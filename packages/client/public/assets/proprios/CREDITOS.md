# Arte própria

Arte feita para o jogo (não vem do Ninja Adventure). O formato de cada folha fica em
`client/src/gfx/characterSheet.ts` (`OWN_HERO_SHEETS`); os scripts e a receita para gerar, em
`client/scripts/pixellab/`. As folhas daqui têm o contorno do pacote aplicado na montagem (estilo provisório);
os quadros como vieram do PixelLab ficam em `client/arte/pixellab/`.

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

Criatura do mar sentada na cauda (24/11/2026, segunda conta do PixelLab). A primeira versão própria, uma sereia
humana de cabelo lavanda, está no commit `bfac910`.

- **Frente**: imagem do pixflux (`create-image-pixflux`, 32×32, depois refeita em 44×44 com a de 32 como
  imagem inicial, força 300). Descrição: "game character sprite, front view: cute sea creature mermaid, not
  human, no hair: rounded fish-like head with big glossy black eyes and a small mouth, blue-green scaly skin,
  translucent pink fin ears and a small dorsal fin crest on top of the head, webbed hands holding a coral staff
  topped by a big floating water bubble orb, lower body is one fish tail curled under her with a pale aqua tail
  fin, no legs, sitting upright on the tail in a small puddle of blue water, bold black outline".
- **Outras direções**: `generate-8-rotations-v3` a partir da frente (desenha as outras 7 combinando com ela).
- **Andar** (`animate-with-text-v3` a partir de cada pose, 6 quadros + o parado; sul, leste e norte): "sea
  creature moving forward by bouncing on her curled fish tail, body bobbing up and down, tail fin swaying,
  puddle of water rippling under her, staff with the bubble orb held still". Oeste = leste espelhado.
- **Ataque** (igual, 4 quadros): "quick magic attack: she swings her coral staff forward and the water bubble
  orb on top flashes bright and shoots a small splash of water forward, then returns to her pose". Oeste = leste
  espelhado.
- Folha: quadros de 44 px. Retrato: recorte da cabeça na frente (`portrait.py`, deslocamento -4, 4).
