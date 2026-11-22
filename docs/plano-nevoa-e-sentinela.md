# Plano: névoa de guerra e sentinela de visão

**Situação:** só planejado, nada implementado. Este arquivo guarda as decisões para quando formos fazer.
Os números são o ponto de partida e vão para `shared/src/balance.ts` (`VISION` e `CONSUMABLES.sentinela`),
como todo balanceamento.

## Objetivo

Hoje cada time vê o mapa inteiro, menos os heróis escondidos em arbusto. Com a névoa, cada time vê só
o que está perto dos seus heróis, minions, torres e sentinelas. Isso dá valor para emboscar, para
controlar a selva e para a sentinela, um consumível novo que deixa um ponto de visão no mapa.

## Decisões

- **Opção da sala, não regra fixa.** `MatchState.fog` (boolean), escolhida pelo dono no lobby como o
  formato (`lobby:fog { on }`). Começa **desligada**: com ela desligada, o jogo fica exatamente como é
  hoje, incluindo a calibração do 2v2. Assim dá para comparar as duas formas pela linha de ritmo
  (`pace.ts` passa a dizer se a névoa estava ligada).
- **Fase 1: névoa de jogo.** O servidor calcula a visão por time e as regras respeitam isso. Os dados
  continuam indo para todos os clientes, e o cliente só não desenha o que o time não vê. É o que já
  fazemos com os arbustos e basta para jogar entre amigos.
- **Fase 2 (opcional, depois): névoa "de verdade".** O servidor deixa de mandar para cada jogador as
  unidades que o time dele não vê (`StateView` do Colyseus). Só vale a pena se alguém começar a ler as
  posições pelo console. Ver *Fase 2* no fim.
- **Visão em círculos.** Árvores e paredes não bloqueiam a visão na fase 1. Linha de visão pelo terreno
  fica para depois, se fizer falta.
- **O terreno é sempre visível** (o mapa é conhecido): a névoa só esconde unidades. Não há a camada
  "explorado / não explorado".
- **Arbustos continuam valendo dentro da visão.** Uma unidade inimiga só é vista se estiver num círculo
  de visão do time **e** não estiver escondida pelas regras de arbusto de hoje (`vision.ts`). Uma
  sentinela dentro de um arbusto conta como herói inimigo no mesmo arbusto: revela quem está nele.

## Números iniciais (`VISION` no `balance.ts`)

| Fonte de visão | Raio (px) | Observação |
|---|---|---|
| Herói vivo | 550 | Morto não dá visão |
| Minion | 400 | Maior que o aggro (200) |
| Torre | 650 | Bem maior que o alcance (220), para ver quem chega |
| Nexus / base | o retângulo `shop` inteiro | A base é sempre visível para o próprio time |
| Sentinela | 450 | Ver *Sentinela* |
| Revelar ao atacar | 1,5 s | Quem ataca ou usa habilidade de dentro da névoa aparece para o alvo pelo mesmo tempo do arbusto (`BUSH.revealMs`) |

Para comparar: o mapa de 1 lane tem 960 px de altura, então um herói no meio da lane vê quase a
altura inteira. A selva e a lane do outro lado do rio ficam no escuro.

## O que fica escondido e o que não

- **Escondido na névoa:** heróis inimigos, minions inimigos, cascas do Switch, sentinelas inimigas e
  projéteis inimigos (o projétil aparece quando entra na visão).
- **Sempre visível:** torres e nexus (são fixos e todo mundo sabe onde estão; a barra de HP é a da
  última vez que o time viu, ou a de agora, a decidir no teste), a runa e o círculo de captura, e o
  terreno.
- **Monstros neutros:** parados em casa ficam sempre visíveis, já que todo mundo sabe onde nascem. Em
  briga ou fora de casa, só quem os vê. Assim o outro time não sabe quem está fazendo o Ciclope ou um
  acampamento. Como são neutros, precisam de um campo por time (`seenBy`, 1 = azul, 2 = vermelho).
- **Avisos que continuam indo para todos:** abates no feed, torre caindo, runa capturada, Ciclope
  morto. São anúncios do jogo, não posição.

## Fase 1: passos (um commit cada)

1. **Conta da visão em `shared`** (`shared/src/vision.ts`): fontes de visão de um time (heróis, minions,
   torres, base, sentinelas) e `isVisibleTo(team, point)`. Fica em `shared` porque o servidor usa para
   as regras e o cliente usa para desenhar a névoa e filtrar efeitos. Testes da conta.
2. **Servidor: quem cada time vê, a cada tick** (`server/src/systems/vision.ts`, generalizando o
   `hidden` de hoje):
   - Com dois times, um boolean por unidade de time basta: `hidden` passa a existir também em
     `Minion`, `Decoy` e `Ward`, e passa a significar "o outro time não vê agora" (névoa **ou**
     arbusto). Neutros ganham `seenBy`.
   - Com a névoa desligada, `hidden` continua sendo só o do arbusto, como hoje.
   - `isValidTarget` (`damage.ts`) passa a recusar qualquer alvo com `hidden`, não só herói. Clique,
     auto-ataque, ataque-movimento, torre, minion e bots já passam por ele.
   - Skillshots e áreas continuam acertando quem está na névoa, como acertam quem está no arbusto.
   - Atacar ou usar habilidade revela pelo `BUSH.revealMs` (`revealHero` já faz isso para heróis).
   - Tick: dá para calcular a cada 2 ticks (100 ms) se pesar. São poucas unidades, então
     provavelmente não precisa.
3. **Lobby: a opção da névoa** (`lobby:fog`, só o dono, desmarca o "Pronto" de todos como o formato) e
   `MatchState.fog`. O lobby mostra "Névoa: ligada / desligada".
4. **Cliente: a névoa na tela.**
   - Uma camada escura (`RenderTexture` do tamanho do mundo, preta com uns 55% de opacidade) da qual se
     apagam os círculos das fontes de visão do próprio time, refeita a cada ~100 ms, com as bordas
     suavizadas.
   - Unidades com `hidden` do outro time não são desenhadas, como o arbusto já faz com heróis.
   - Minimapa: a mesma névoa por cima do chão, e só os inimigos visíveis.
   - Opcional: um "fantasma" apagado do herói inimigo por 2 s onde ele sumiu.
5. **Cliente: nada vazando da névoa.** Números de dano, sons, efeitos de habilidade, projéteis e o
   anel do retorno só aparecem se o ponto estiver visível para o time (com a conta do passo 1). Para
   o próprio time, sempre aparecem.
6. **Bots usando só a visão do time.**
   - `updateEnemyMemory` (`botMap.ts`) já separa inimigo visível de lembrado (`KnownEnemy.visible`,
     `LastSeen`) para os arbustos. Ela passa a usar o `hidden` geral, e a memória de `BOT.memoryMs`
     vale também para quem sumiu na névoa.
   - Auditar em `heroBot.ts` toda leitura direta de `state.players` / `state.minions` / monstros
     inimigos (luta, `isUnsafe`, runa, Ciclope, acampamentos, `minionsOnMe`) para passar pela visão do
     time.
   - Sem isso os bots ficariam com "wallhack".
7. **`CLAUDE.md`** (seções *Arbustos*, *Estado sincronizado*, *Lobby*, *Bots*, *HUD*) e a linha de
   ritmo com a névoa. Depois, calibrar os raios jogando.

## Sentinela de visão (ward)

Consumível comprado na loja que, usado, deixa no chão uma sentinela que dá visão por um tempo. Com a
névoa desligada ela ainda serve para uma coisa: revelar quem está no arbusto em que foi posta. O
valor de verdade vem com a névoa, então entra depois da fase 1.

### Regras (`CONSUMABLES.sentinela`)

| Regra | Valor inicial |
|---|---|
| Preço | 75 de ouro |
| Carrega até | 2 (fora dos 4 espaços, como a poção) |
| Tecla | **2** (a 1 é a poção) |
| Alcance para colocar | 500 px do herói, num tile andável (não na água nem na parede; arbusto pode) |
| Duração | 90 s |
| Visão | 450 px (`VISION.sentinela`) |
| Sentinelas ativas por herói | 2: a terceira faz a mais antiga sumir |
| Vida | 3 golpes: cada auto-ataque tira 1, seja qual for o dano. Habilidades, torres e minions não a atacam |
| Matar uma sentinela | 25 de ouro para quem matou, evento no feed do time dela |

- **Visível para o inimigo** quando está na visão dele, como qualquer unidade. Sem item de detecção e
  sem invisibilidade nesta versão.
- Dentro de um arbusto, conta como herói inimigo no mesmo arbusto: revela quem está escondido nele.
- Não bloqueia caminho e não entra na separação entre unidades.
- Colocar não revela o herói e não cancela o retorno à base.

### Implementação

1. **Consumíveis genéricos.** Hoje o sistema serve só para a poção (`Hero.potions`, `consumables.ts`,
   `CONSUMABLES.pocao` direto no HUD e na loja).
   - Generalizar: `useConsumable { id, x?, y? }` (o ponto para a sentinela), um contador por
     consumível no `Hero` (`wards` ao lado de `potions`) e a loja/HUD lendo a lista `CONSUMABLES`.
   - `netWorth` conta as duas.
2. **Estado:** `wards: MapSchema<Ward>` no `MatchState`. `Ward extends Unit`: `ownerId`, `until`, `hidden`.
   Sistema `server/src/systems/wards.ts`: colocar (validações acima), expirar, levar golpe, morrer.
   A sentinela entra como fonte de visão no passo 1 da névoa e como "inimigo no arbusto" em `isConcealed`.
3. **Cliente.**
   - Sprite: escolher no pacote Ninja Adventure, por exemplo uma lanterna ou um totem de `Items/` ou
     `Backgrounds/`, e registrar em `CREDITOS.md`.
   - Na tela: anel da cor do time no chão e o tempo restante só para o próprio time.
   - Mira: com a tecla 2 aparece o alcance e o ponto, e o clique coloca. No toque, um botão ao lado da
     poção que mira arrastando, como as habilidades.
   - Minimapa: olhinho da cor do time.
   - Loja: ícone e texto.
4. **Bots.**
   - Compram 1 sentinela depois das poções.
   - Colocam em pontos fixos por mapa (entrada da passarela da runa, entrada da selva inimiga), quando
     passam perto e não há uma do time ali.
   - Atacam sentinela inimiga visível quando não há luta.
5. **Testes:** colocar fora do alcance ou na água é recusado; a terceira apaga a mais antiga; expira;
   3 golpes matam e dão ouro; dentro do arbusto revela quem está nele; com a névoa, dá visão no raio.

## Fase 2: névoa "de verdade" (`StateView`)

- O Colyseus 0.18 tem `StateView`: cada cliente recebe só as entidades adicionadas à visão dele.
  A cada atualização da visão, o servidor adiciona/remove cada unidade inimiga da visão dos clientes
  do outro time.
- **Riscos a verificar antes:**
  - como marcar os campos/coleções com o estilo `schema({...})` + `t.*` que usamos (sem decorators);
  - o cliente criar/destruir as views quando a entidade entra e sai (hoje elas só nascem e morrem);
  - a interpolação reiniciando na volta;
  - a reconexão refazendo a visão;
  - os relatos de problema, que hoje guardam o estado inteiro (no servidor continua inteiro, então tudo bem).
- Os eventos com posição (`skill`, `heal`, dano) também precisariam ir só para quem vê.

## Fora deste plano

Linha de visão bloqueada pelo terreno, camada de "explorado", sentinela de detecção / invisibilidade e
névoa ligada por padrão (decidir depois de jogar com ela).
