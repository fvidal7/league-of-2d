# League of 2D — Especificação do Projeto

**League of 2D** (nome provisório): jogo MOBA 2D top-down em pixel art, jogado no navegador, feito para partidas casuais entre amigos (1v1 até 4v4). Visual de referência: mapa em tiles visto de cima (grama, pedra, água), torres nas lanes, heróis com nome e barra de vida acima da cabeça, câmera com arraste para mover e scroll para zoom.

## Objetivo do MVP

Protótipo jogável: **1 lane, 2 times, torres, minions, 3 heróis com Q/W/R, loja de itens, lobby por código de sala**. Priorizar o jogo funcionando em rede, deixando o polimento para depois.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Linguagem | TypeScript 6 em tudo (monorepo). Não usar TS 7 ainda: o `schema-codegen` do Colyseus não roda nele. |
| Cliente | Phaser 4 + Vite |
| Servidor | Node 22 com Colyseus 0.18 (`colyseus`, `@colyseus/schema` 5) rodando via `tsx` |
| Cliente ↔ servidor | `@colyseus/sdk` (WebSocket). O antigo `colyseus.js` parou na 0.16. |
| Schemas | Estilo `schema({...}, "Nome")` com `t.*`, **sem decorators** (evita `experimentalDecorators`/`useDefineForClassFields`). |
| Pathfinding | A* próprio em `shared/`, com suavização de caminho (linha de visão) |
| Mapas | JSON no formato do Tiled, **gerado por script em `shared/`** no MVP; editável no Tiled depois |
| Assets | Ninja Adventure Asset Pack (CC0, 16×16, ampliado 2×; sons em `sfx/`) em `client/public/assets/ninja` (origem de cada arquivo em `CREDITOS.md`). O mapa continua com tiles lógicos; o visual (autotile, árvores, pedras) é escolhido no cliente em `client/src/gfx/` |
| Testes | Vitest nos sistemas do servidor e no `shared` |
| Gerenciador | pnpm workspaces |
| Deploy | Uma VPS com Docker: o Node serve o cliente estático e o WebSocket no mesmo domínio, atrás do Caddy (HTTPS/WSS). Sem Vercel. |

## Estrutura de pastas

```
/
├─ CLAUDE.md
├─ package.json            # workspaces + scripts raiz
├─ pnpm-workspace.yaml
├─ packages/
│  ├─ shared/              # código usado por cliente e servidor
│  │  └─ src/
│  │     ├─ balance.ts     # TODOS os números de balanceamento
│  │     ├─ protocol.ts    # nomes de rooms/mensagens e formato dos comandos
│  │     ├─ schema/        # MatchState, Hero, Minion, Tower, Projectile (@colyseus/schema)
│  │     ├─ map/           # gerador do mapa (formato Tiled) e grid de colisão
│  │     └─ pathfinding/   # A* + suavização
│  ├─ server/              # Colyseus: room, simulação, IA
│  │  └─ src/
│  │     ├─ index.ts
│  │     ├─ rooms/MatchRoom.ts
│  │     └─ systems/       # movement, combat, minionAI, towerAI, spawn, economy
│  └─ client/              # Phaser + Vite
│     ├─ public/assets/    # tilesets e sprites
│     └─ src/
│        ├─ main.ts
│        ├─ scenes/        # Boot, Menu, Lobby, Match, HUD
│        ├─ net/           # conexão e interpolação
│        └─ entities/      # visuais de herói, minion, torre
└─ docker/
   └─ Dockerfile.server
```

O cliente importa os schemas de `shared` só como tipo (`import type`); o estado é reconstruído pelo SDK.

---

## Arquitetura de rede (regras obrigatórias)

1. **Servidor autoritativo.** Toda a lógica de jogo (movimento, dano, morte, ouro, spawn) roda só no servidor. O cliente nunca decide o resultado de nada.
2. **Tick do servidor: 20 Hz** (`setSimulationInterval`, 50 ms). Patch de estado: 20 Hz.
3. **O cliente envia só comandos (intenções):**
   - `move { x, y }`: clique direito no chão
   - `moveDir { x, y }`: controle WASD, direção das teclas apertadas (`0, 0` = soltou); mandado só quando muda
   - `attack { targetId }`: clique direito em um inimigo
   - `attackMove { x, y }`: tecla A + clique esquerdo no chão (esquema de mouse)
   - `cast { slot: "Q" | "W" | "R", x?, y?, targetId? }`
   - `stop {}` (também desiste do retorno à base)
   - `recall {}`: voltar para a base (tecla B)
   - `buy { itemId }` / `sell { slot }`: loja (na própria base ou morto)
   - `buyConsumable { id }` / `useConsumable { id }`: consumíveis (comprar na loja; usar pelas teclas numéricas)
   - `ping { kind, x, y, targetId? }`: sinal rápido para o time (ver *Sinais*)
   - `surrender { yes }`: abre a votação para se render (`yes: true`) ou vota nela (ver *Render-se*)
4. **Validação no servidor:** checar alcance, cooldown, mana e se a unidade está viva, e descartar comandos inválidos. Exceção: habilidade pedida até **200 ms** antes de poder sair (recarga, atordoar, medo ou prisão acabando, ou no meio de um avanço) fica guardada e sai no primeiro tick em que der (`server/src/systems/castBuffer.ts`, `INPUT_BUFFER` no `balance.ts`, `isCastBufferable` em `shared/src/skills.ts`; o cliente manda em vez de avisar "em recarga"). Um pedido por herói (o mais novo vale); `stop` e morrer desistem.
5. **Cliente:**
   - Todas as entidades, inclusive o próprio herói, são **interpoladas** entre snapshots (~100 ms de buffer; buffer menor para o próprio herói).
   - **Sem predição no MVP.** A resposta imediata vem do indicador de clique. Só adicionar predição se o teste real mostrar que precisa.
6. A lógica que precisa rodar igual nos dois lados (A*, constantes, dados dos heróis, schemas) fica em `packages/shared`.
7. **Valores que mudam com o tempo vão como horário, não como contador** (`qReadyAt`, `respawnAt`, `stunUntil`), para não gerar patch a cada tick. O cliente calcula o restante.
8. **Reconexão:** `allowReconnection` por 20 s no lobby e por `LEAVER.reconnectSeconds` (180 s) na partida; enquanto o jogador está fora, um bot assume o herói (ver *Quem cai, sai ou fica parado*).

## Rooms

- **Uma room só: `MatchRoom`**, que começa em `phase: "lobby"` e passa para `"playing"` e `"ended"`.
- O `roomId` é o próprio código curto da sala (ex.: `K7QF`); entrar é `joinById(codigo)`.
- **Mapa por formato:** a sala nasce no mapa de 1 lane (`lane1`) e, ao começar a partida, passa para o do formato (`mapForTeamSize` em `shared/src/map/gameMap.ts`: 1v1 e 2v2 → `lane1`; 3v3 e 4v4 → `lane2`, de 2 lanes) e cria as torres, os monstros e as runas dele (`useMatchMap` em `server/src/systems/lobby.ts`). Tudo o que depende do mapa (grid, arbustos, lanes, nascimento, loja) vem do mapa da partida: `World.map`, `World.grid` e `World.bushes` no servidor; `gameMap(state.mapId)` no cliente.
- **Registro de partidas** (`server/src/matchLog.ts`, formato `MatchLog` em `shared/src/matchLog.ts`): toda partida vira uma linha JSON em `MATCHES_DIR` (padrão `packages/server/matches/`, fora do git), num arquivo por dia (`AAAA-MM-DD.jsonl`). A room junta a linha do tempo pelos eventos do tick (`MatchRecorder.observe`: torres, abates com as assistências, Ciclope, runas capturadas, virada) e grava no fim da partida ou, se todos os humanos saíram com ela rolando, no `onDispose` (motivo `abandonada`). Traz sala, formato, mapa, modo, horários, duração, vencedor, motivo (`World.endReason`, passado a `endMatch`: `nexus`, `rendicao` ou `abandonada`) e, por jogador, herói, time, bot ou não (o herói de um jogador que o bot assumiu continua contando como gente), lane escolhida, papel, nível, K/D/A, ouro total, itens, poções, se saiu no meio, quedas de conexão, se o bot assumiu e por quantos segundos (`leaverSnapshot`) e as **estatísticas da partida** (`server/src/systems/matchStats.ts`, `World.stats`, só no servidor): dano em heróis, em estruturas e em minions e monstros, dano recebido (o que entrou, HP e escudo, já com resistências; contado em `applyDamage`), cura em aliados e nele mesmo (`healHero`), escudo dado a aliados e a si (`shield` e as passivas Sacrifício e Saciar), últimos golpes em minions e monstros e tempo morto. Os últimos golpes vão também para o estado (`Hero.cs`), para o placar.
- **`pnpm sim`** (`server/scripts/sim.ts`): roda partidas só de bots em lote, sem rede (formato 1 a 4, o mapa é o do formato; `--partidas`, `--minutos` de limite, `--saida`, `--sem-gravar`). Grava no mesmo formato, em `matches/sim/`, com modo `sim` (quem passa do limite termina com motivo `limite`), e imprime a duração (mediana e p90), quantas passaram do limite, vitórias por lado, custo do tick (média, p99 e máximo) e o patch médio (`Encoder` do `@colyseus/schema`). Sem semente: comparar por amostra grande (30 ou mais). Uma partida 2v2 leva uns 6 s.
- **`pnpm stats`** (`server/scripts/stats.ts`, contas em `server/src/statsReport.ts`): lê os `.jsonl` de `MATCHES_DIR` (com as subpastas, como `sim/`) e mostra partidas por formato e modo, duração por formato (mediana e p90, só as que tiveram vencedor), motivo do fim, vitórias por lado, primeira torre (quando cai e se quem derrubou venceu), nível e ouro médios no fim e, por herói, jogos, taxa de vitória (vitórias/partidas com vencedor), K/D/A, dano em heróis, cura e escudo em aliados e últimos golpes médios. Filtros: `--desde`/`--ate` (AAAA-MM-DD), `--formato`, `--humanos` (só partidas com gente e, por herói, só quem jogou com gente), `--sim` e `--pasta`.
- Do mesmo registro sai a linha de **ritmo** no log do servidor (`paceSummary` em `server/src/systems/pace.ts`): formato e mapa, duração, vencedor, abates, quando cada torre caiu, nível e ouro total médios. Serve para calibrar a duração (alvo: ~10 min). Os testes de duração do dono são em 2v2.

## Estado sincronizado (`@colyseus/schema`)

```
MatchState
  phase: "lobby" | "playing" | "ended"
  winner: "blue" | "red" | ""
  time: number                       // ms desde o início
  killsBlue, killsRed: number
  players: MapSchema<Hero>           // chave = sessionId
  minions: MapSchema<Minion>
  towers:  MapSchema<Tower>
  projectiles: MapSchema<Projectile>
  teamSize: number                   // formato da sala: 1 (1v1) a 4 (4v4), padrão 2
  hostId: string                     // sessionId do dono da sala (muda o formato)
  monsters: MapSchema<Monster>       // Ciclope (chave = "ciclope") e monstros dos acampamentos (ex.: "urso_baixo_azul_1")
  runes: MapSchema<Rune>             // ponto de runa da ilha do rio de baixo (chave = "runa")
  decoys: MapSchema<Decoy>           // cascas da Troca de pele do Switch
  mapId: "lane1" | "lane2"           // mapa da partida (escolhido pelo formato ao começar)
  endReason: string                  // por que acabou ("nexus", "rendicao"...; `endMatch`), para a tela de fim

Unit (base): id, team, x, y, hp, maxHp, dead
Hero extends Unit: name, heroType, ready, lanePick, connected, mana, maxMana, level, xp, gold,
                   kills, deaths, streak, qReadyAt, respawnAt, targetId,
                   wReadyAt, rReadyAt, items (ArraySchema<string>), stunUntil, slowUntil,
                   shieldHp, shieldUntil, hidden, epicBuffUntil, speedUntil, rootUntil, lifestealUntil,
                   poisonUntil, woundUntil, fearUntil, undyingUntil, rushUntil,
                   recallUntil, potions, potionUntil, runeRegenUntil, runeGuardUntil, airborneUntil,
                   flyingUntil, passiveStacks, knockUntil, cs,  // cs: últimos golpes em minions e monstros
                   botControlled,  // um bot assumiu o herói (o jogador caiu, saiu ou ficou parado)
                   assists         // assistências em abates de heróis
Minion extends Unit: kind ("melee" | "ranged" | "super"), lane, targetId, stunUntil, slowUntil, rootUntil,
                     poisonUntil, fearUntil, knockUntil
Tower extends Unit: tier ("outer" | "inner" | "nexus"), lane ("mid" | "top" | "bot"; "" no nexus)
Monster extends Unit: kind ("ciclope" | "cogumelo" | "fera" | "urso" | "slime" | "slimeMini"), targetId, respawnAt,
                      level   // team = "neutral"; level: acampamentos, sobe a cada vez que voltam
Rune: id, kind ("velocidade" | "cura" | "escudo" | "" = nenhuma agora), x, y, respawnAt,
      capTeam, capProgress, capAt, capRate   // captura: progresso em capAt e quanto muda por segundo
Decoy extends Unit: ownerId, until   // o cliente desenha com nome, nível e HP do dono
Projectile: id, kind ("tower" | "ranged" | "basicArrow" | "fireball" | "arrow" | "cacador" | "shuriken" | "chamado"
                      | "cuspe" | "cuspeVenenoso" | "faca" | "bumerangue" | "jato" | "maremoto"),
            x, y, targetId, targetX, targetY, ownerTeam, speed
```

---

## Regras do jogo (MVP)

### Mapa
Dois mapas, gerados por `pnpm gen:map` em `shared/maps/` (o que é comum aos geradores fica em `shared/src/map/mapBuilder.ts`): **`lane1`** (`lane.json`, 1v1 e 2v2), descrito logo abaixo, e **`lane2`** (`twolanes.json`, 3v3 e 4v4), descrito em *Mapa de 2 lanes*. Cada mapa traz, além dos tiles, os pontos de nascimento, as torres (com `tier` e `lane`), um retângulo `shop` por time (a base, onde a loja funciona), os monstros, a runa e uma polyline por lane (`lane_mid`, `lane_top`, `lane_bot`), da base azul até a vermelha.

- Grid de tiles 32×32, mapa de **100×30 tiles** (3200×960 px), **uma lane horizontal** de pedra no meio.
- Por time: 2 torres + 1 nexus. A base azul fica à esquerda e a vermelha à direita.
- Posições aproximadas (coluna do tile): nexus 5, inner 20, outer 34; o lado vermelho é espelhado (65, 79, 94). O herói nasce na coluna 8, **na frente do nexus** (entre ele e a saída da base), para não sair de cara nele; no mapa de 2 lanes também. Isso deixa uns 550 px de zona neutra entre os alcances das torres externas (~2 s andando do meio até a torre), para dar espaço de luta e emboscada; a interna e a externa ficam a 448 px, sem os alcances se encostarem.
- Camada de colisão (`collision`) usada pelo servidor para gerar o grid do A*.
- Água e paredes bloqueiam a passagem; a lane de pedra é o caminho dos minions (a grama dos lados também é andável).
- **Ponte** sobre o rio com **6 tiles** de largura (`LAYOUT.bridge`; no mapa de 2 lanes, `bridgeMargin`), um a mais que a lane de cada lado, para a briga no meio não ficar num corredor; os arbustos da zona neutra encostam nas pontas dela.
- **Arbustos** (tile `BUSH`, retângulos em `LAYOUT.bushes` no gerador, espelhados): 7 por lado — beira da lane na zona neutra (acima e abaixo), beira da lane na frente da torre externa (logo fora do alcance dela), bosques de cima e de baixo, na entrada da passarela do covil e na entrada da passarela da runa. Dá para andar neles.
- **Covil do monstro épico:** o rio alarga num lago acima da ponte (`LAYOUT.lake`) com uma ilha de terra no meio (`LAYOUT.lair`, tile `LAIR`), ligada a cada margem por uma passarela de madeira (`LAYOUT.walkway`, tile `WALKWAY`). O ponto `ciclope` (tipo `monster`) fica no centro, no eixo do espelho.
- **Ilha da runa:** o mesmo esquema, menor, no rio abaixo da ponte (`LAYOUT.runePond`, `runeIsland`, `runeWalkway`); é também uma segunda travessia do rio. O ponto `runa` (tipo `rune`) fica no centro.
- **Acampamentos e trilhas** (`LAYOUT.camps` e `LAYOUT.trails`, espelhados): 2 acampamentos por lado, cada um numa clareira com chão de terra (tile `TRAIL`); os monstros são pontos tipo `monster` com as propriedades `kind` e `camp` (`cima_azul`, `baixo_vermelho`...). Trilhas de terra (também `TRAIL`, andáveis) ligam a lane aos acampamentos, ao covil e à ilha da runa, com um atalho saindo da lane perto de cada torre.

### Mapa de 2 lanes (3v3 e 4v4)
- Gerador em `shared/src/map/generateTwoLaneMap.ts` (`TWO_LANE_LAYOUT`, espelhado em `99 - coluna`): **100×50 tiles** (3200×1600 px). Lanes paralelas de pedra em cima (linhas 5–8) e embaixo (41–44).
- Base no meio da altura (colunas 1–10, linhas 19–30), com uma saída de pedra para cada lane (colunas 5–8) e uma porta para a jungle (linhas 23–26). Nexus em (5, 24,5).
- Por time e por lane: torre interna (coluna 20) e externa (34). Ids `inner_top_blue`, `outer_bot_red` etc.; nexus `nexus_blue`.
- Rio no centro com uma ponte de 6 tiles em cada lane; entre as lanes, o lago do Ciclope (ilha nas linhas 14–21) e o laguinho da runa (ilha nas linhas 30–34), cada um com passarelas.
- 3 acampamentos por lado: cogumelos perto da lane de cima (`cogumelos_azul`), urso + 2 feras no centro da jungle (`urso_azul`) e o Slime perto da lane de baixo (`slime_azul`). Trilhas: porta da base → urso, uma espinha de lane a lane, cogumelos → covil, cada lane → seus acampamentos e runa → trilha do urso.

### Arbustos (esconderijo)
- Herói dentro de um arbusto fica **invisível para o time inimigo** (`Hero.hidden`, calculado no servidor em `server/src/systems/vision.ts` no começo de cada tick). Os aliados o veem translúcido.
- Escondido, ele não pode ser alvo de clique, auto-ataque, torre, minion, bot nem da Marca da morte. Skillshots e áreas ainda acertam. Quem o perseguia perde o alvo.
- Ele aparece quando ataca ou usa habilidade (por `BUSH.revealMs`), quando um herói inimigo entra no mesmo arbusto (`BushMap` em `shared/src/map/bushes.ts` agrupa os tiles em arbustos), quando um herói ou minion inimigo chega a `BUSH.revealRadius` px ou quando está no alcance de uma torre inimiga.
- A posição do escondido continua indo para todos os clientes (o cliente só não desenha). Entre amigos tudo bem; esconder de verdade seria filtrar por time com `StateView` do Colyseus.

### Runas (área de dominação)
- Lógica em `server/src/systems/runes.ts`, números em `RUNE` no `balance.ts`. A primeira aparece aos **1:00** na ilha do rio de baixo; depois de capturada, outra aparece **75 s** depois. O tipo é sorteado e nunca repete o anterior.
- **Captura:** um círculo de **70 px** em volta da runa. Um time precisa ficar **5 s** com herói vivo dentro e nenhum inimigo vivo dentro (mais aliados não aceleram; escondido ou camuflado conta). Com os dois times dentro o progresso **pausa**; vazio, ele **cai** na mesma velocidade; com só o outro time dentro, cai até zero e depois passa a subir para ele. O progresso vai como horário (`capProgress` em `capAt`, mudando `capRate` por segundo); `captureProgress` em `shared/src/runes.ts` calcula o atual nos dois lados.
- **Efeito para o time inteiro por 30 s** (vivos e mortos; morrer não tira): **velocidade** (+15% de velocidade de movimento, `Hero.speedUntil`, aura amarela), **cura**, mostrada como "regeneração" (1% do HP e da mana máximos por segundo, `Hero.runeRegenUntil`, nos pulsos da regeneração; o veneno reduz a do HP) ou **escudo**, mostrada como "proteção" (12% menos dano recebido, `Hero.runeGuardUntil`, dentro do limite de redução de dano). Aura da cor da runa no herói e selo com os segundos no canto do retrato (`hud/RuneBadge.ts`). A casca do Switch copia as runas do dono.
- Evento `rune` (`spawn`/`capturing`/`taken`, com o `team`): aviso para todos quando aparece, aviso para o outro time quando um time começa a capturar (uma vez por time a cada runa), aviso com o efeito para o time que capturou e linha no feed. Cliente: o círculo no chão e um anel na cor do time que enche no sentido horário (meio apagado quando disputado) em `entities/RuneView.ts`; no minimapa, contorno na cor do time que está capturando (piscando quando disputado). Os bots vão para o centro do círculo a até 900 px se nenhum herói inimigo à vista estiver mais perto dela, e ficam até capturar; se um aliado já está capturando sozinho, deixam para ele.

### Acampamentos da jungle
- Lógica em `server/src/systems/camps.ts`, números em `CAMP` e `CAMP_MONSTERS` no `balance.ts`. Por lado: **acampamento de cima**, perto da base (2 cogumelos: 250 HP, 12 de dano), e **acampamento de baixo**, longe e perto da runa (1 urso: 450 HP, 18 de dano; 2 feras: 200 HP, 10 de dano). Neutros, imunes a atordoar e lentidão. O de cima dá para fazer sozinho no nível 1; o de baixo, sozinho a partir do nível 1–3 (lutadores no 1, perdendo uns 30–45% da vida; magos e suportes precisam das habilidades), para a selva ser uma "lane" possível. No mapa de 2 lanes são 3 por lado (ver *Mapa de 2 lanes*): o urso com as feras fica no centro da jungle e entra o acampamento do Slime perto da lane de baixo.
- **Crescem a cada volta** (`CAMP.growth*`, `campPower`/`campReward` no `balance.ts`, `Monster.level`): cada vez que o acampamento volta depois de limpo, os monstros vêm um nível acima, com +8% de HP e dano e +10% de ouro e XP, até o nível 7. Quem nunca é limpo não cresce. O nível aparece numa caixinha à esquerda da barra de HP.
- **Slime** (`CAMP_MONSTERS.slime.splitInto`): o grande (360 HP, 13 de dano) solta, ao morrer, 2 Slimes pequenos (130 HP, 8 de dano, mais rápidos) onde ele estava, no nível dele e já brigando com quem brigava com ele (respingo azul no cliente). Os pequenos são criados junto com ele (`<id>_filho_N`), mortos, e só aparecem assim; o acampamento volta quando os 3 morrem.
- Na primeira vez, **todos os acampamentos nascem juntos**, uns 3 s depois de as primeiras ondas se encontrarem na lane: **0:21** no mapa de 1 lane e **0:26** no de 2 lanes (`CAMP.firstSpawnSeconds` por mapa; um teste confere a distância até o encontro das ondas). Ficam parados até alguém bater: bater em um puxa o acampamento inteiro, que persegue (andando, com A*) quem os feriu nos últimos 4 s enquanto ele estiver a até 300 px de casa. Sem ninguém assim (ou escondido em arbusto), voltam para casa recuperando o HP aos poucos (25% do máximo por segundo, `CAMP.recoverHpFractionPerSecond`). Não bloqueiam o grid (diferente do Ciclope) e entram na separação entre unidades.
- **Último golpe:** ouro para quem matou (cogumelo 25, fera 22, urso 45, Slime 30, Slime pequeno 15) e XP dividido entre os heróis do time dele a até 600 px (35 / 35 / 75 / 40 / 20), mais o crescimento. Não conta abate. O acampamento volta **75 s** depois que o último monstro dele morre (os já mortos ficam com `respawnAt = 0` até lá).
- Cliente: `entities/CampMonsterView.ts` (sprites de 16 px do pacote, andando nas 4 direções; o ataque é um bote para a frente), interpolados como os minions; pontinhos roxos no minimapa enquanto estão vivos.

### Monstro épico (Ciclope)
- Lógica em `server/src/systems/monsters.ts`, números em `MONSTER` no `balance.ts`. Neutro (`team = "neutral"`), parado no centro do covil (bloqueia o caminho como uma torre), imune a atordoar e lentidão.
- Nasce aos **3:00** (`firstSpawnSeconds`) e volta **3 min** depois de morrer. Morto, mostra no covil o tempo até voltar.
- Só briga com heróis que o feriram nos últimos 6 s e estão a até 320 px dele; sem ninguém assim, recupera o HP rápido, mas aos poucos (20% do máximo por segundo, `MONSTER.recoverHpFractionPerSecond`), e quem voltar a bater briga com o HP que ele tiver (não dá para puxar nem bater de fora do covil). 2500 HP, 45 de dano a 0,8/s com alcance de 210 px da borda dele (mais que qualquer herói) e, a cada 7 s de briga, um **golpe no chão**: aviso no chão e, 1 s depois, 110 de dano num raio de 150.
- Auto-ataque e habilidades acertam ele; morrer para ele não dá ponto ao outro time.
- **Último golpe:** 150 de ouro e 150 de XP para cada herói do time (vivo ou morto) e a **Bênção do Ciclope** para os vivos por 90 s (`Hero.epicBuffUntil`, aura roxa no chão; morrer tira): +20% de dano (auto-ataque e habilidades), +60% no auto-ataque em torres e no nexus, e os minions aliados a até 400 px de um herói com a Bênção causam +50% de dano e levam 40% menos (aura roxa neles; `isMinionEmpowered` em `shared/src/epic.ts`, usado pelo servidor e pelo cliente). Evento `monster` (`spawn`/`slain`) vira aviso e linha no feed.
- Os bots ajudam um aliado (humano ou bot) que já está brigando com o Ciclope e começam junto com um aliado próximo quando os dois estão no nível 5+ com 70%+ de HP; nunca sozinhos, nem com herói inimigo à vista a até 700 px do covil (`BOT.epic*`). Começar, ajudar e continuar dependem da conta `canFinishEpic` (tempo para matá-lo × dano dele cabe na vida do time acima de `BOT.fleeHp`, poções incluídas); já na briga, só largam se a conta falhar, se aparecer inimigo ou na hora de recuar. Revezam: com o Ciclope nele e abaixo de `BOT.epicSwapHp`, o bot sai do alcance para ele passar a um aliado com mais vida e depois volta a bater.

### Movimento e colisão
- A* no grid de tiles, com suavização do caminho por linha de visão.
- Unidades não entram no A*. Elas se separam com um empurrão suave no servidor para não se empilharem.
- Torres, nexus e o Ciclope bloqueiam o grid (`server/src/grid.ts`); a torre só na própria coluna de tiles (32×64 px), o resto do corpo é a colisão suave. Torre destruída deixa de bloquear: `destroyTower` troca `World.grid` pelo grid sem as caídas (`mapGrid(map, caídas)`, guardado por combinação).
- Habilidades de deslocamento (Investida, Passo ágil, Bomba de fumaça, Marca da morte, Mil cortes, Chamado da coroa, Troca de pele, Salto brutal, Pirueta, Rasante) param ao encontrar um tile bloqueado. As exceções são o **Voo** e o **Mergulho** da Nyx: passam por cima de paredes e água e só o pouso precisa ser chão livre (em `server/src/systems/coruja.ts`: no Mergulho, `landingSpot` volta pela linha até o chão livre; no fim do Voo, `nearestGround` procura em volta e, sem nada, ela volta ao último chão por onde passou).

### Auto-ataque e kite
- Depois de cada auto-ataque o herói fica parado 20% do intervalo entre ataques, no máximo 0,2 s (`HERO_ATTACK` no `balance.ts`, `attackLockUntil` em `combat.ts`): é o custo de andar entre um golpe e outro, para o kite não ser de graça.
- **Atacar andando pelo joystick ou WASD** (`orderAttack`/`orderMoveDir` em `server/src/systems/combat.ts`): o pedido de ataque não para o herói nem cancela a direção. Ele bate uma vez quando o alvo estiver no alcance e o ataque pronto, sem perseguir; o pedido vale até o próximo ataque ficar pronto + 1 s. Soltar a direção com o pedido ainda valendo vira um ataque normal (persegue). Mudar de direção andando mantém o pedido; começar a andar cancela o alvo.

### Condição de vitória
Destruir o nexus inimigo. Torres precisam ser derrubadas em ordem (`isTowerInvulnerable` em `shared/src/towers.ts`): a interna fica invulnerável enquanto a externa **da mesma lane** estiver de pé, e o nexus enquanto todas as internas do time estiverem de pé (no mapa de 2 lanes, basta derrubar uma lane inteira).

### Render-se
- Votação do time (`server/src/systems/surrender.ts`, números em `SURRENDER` no `balance.ts`): a partir de **8:00** (`minMinutes`), qualquer humano abre pelo menu (mensagem `surrender { yes: true }`, que já conta como o voto dele). Votam os humanos conectados do time (`surrenderVoters`, pelos registrados em `World.humans`); bots não votam e um time sem humano conectado não se rende. Dura **30 s** (`voteSeconds`); passa com todos a favor (`endMatch(world, outroTime, "rendicao")`); um "não" ou o tempo acabando derrubam, e o time espera **2 min** (`cooldownSeconds`) para abrir outra. Quem cai no meio deixa de contar.
- O evento `surrender` (`start`, `vote`, `passed`, `failed`, com quem votou sim, quantos precisam e quando acaba) vai só para o time que vota. Cliente: painel no topo, embaixo do placar, com "Render-se? 1/2 a favor", o tempo e Sim/Não para quem ainda não votou (`hud/SurrenderPanel.ts`); aviso quando um aliado abre e quando não passa. Na tela de fim, embaixo do título, "Seu time se rendeu" ou "O time inimigo se rendeu" (`MatchState.endReason`).

### Valores iniciais (em `shared/src/balance.ts`, fáceis de ajustar)

| Entidade | HP | Dano | Alcance (px) | Vel. ataque | Velocidade |
|---|---|---|---|---|---|
| Torre | 1600 | 120 | 220 | 1.0/s | — |
| Nexus | 2000 | 180 | 230 | 1.0/s | — |
| Minion melee | 300 | 15 | 40 | 1.0/s | 90 px/s |
| Minion ranged | 200 | 20 | 160 | 0.8/s | 90 px/s |

- Ondas de minions: a cada **30 s**, 3 melee + 2 ranged por time em cada lane do mapa. **Minions mais fortes com o tempo:** quem nasce ganha +4% de HP e dano por minuto de partida, até +60% (`minionPower` no `balance.ts`; o dano fica em `MinionRuntime.power`), para a lane não ficar parada.
- **Super minion:** depois que um time derruba a torre interna (a segunda) do inimigo numa lane, toda onda dele naquela lane traz na frente 1 super minion (900 HP, 45 de dano corpo a corpo, `MINION.super`; desenhado como o melee, bem maior). Aviso para os dois times quando a torre cai. **Virada:** a partir dos **8:00** (`WAVE.superForAllMinutes`) as ondas dos dois times trazem o super minion, com ou sem torre interna (evento `lateWaves`, aviso e linha no feed).
- Ouro: cada herói começa a partida com **500** (`GOLD.start`, dado em `startMatch`), o bastante para um item inicial e uma poção; depois, 20 por last hit em minion (50 no super minion), 300 por kill de herói, 150 por torre (para o time inteiro) e 1,5 por segundo para todos (vivos ou mortos; a fração acumula em `World.passiveGoldCarry`). Quando um minion inimigo morre, os heróis vivos a até 600 px que não deram o último golpe ganham **20%** do ouro dele (`GOLD.minionShare`; vale também se ele morreu para minion ou torre), sem número flutuante. Gasto na loja.
- **Sequência de abates** (`KILL_STREAK` e `killBounty` no `balance.ts`, em `killHero` de `heroLifecycle.ts`): `Hero.streak` conta os abates desde a última morte (morrer para qualquer coisa zera). Quem abate um herói em sequência ganha, além dos 300, **+100 por abate da sequência dele além do primeiro, até +500** (ajuda quem está perdendo a voltar). O placar mostra quanto cada um vale a mais ("+200" embaixo do K/D/A) e o feed e um aviso dizem quem encerrou a sequência de quem.
- **Assistências** (`ASSIST` no `balance.ts`, `server/src/systems/assists.ts`, chamado por `killHero`): quando um herói morre, ganha assistência (`Hero.assists`) cada herói do time de quem abateu (menos ele) que, nos últimos **10 s**, causou dano na vítima (pelo registro do resumo da morte, `World.damageTaken`) ou curou ou deu escudo em quem abateu (`World.recentSupport`, anotado por `recordHealStat`/`recordShieldStat`). Os assistentes dividem **150** de ouro e cada um vivo a até `XP.shareRadius` da vítima ganha **metade** do XP do abate. **Abate roubado:** morte para torre, minion ou monstro com um herói inimigo batendo na vítima nesse tempo vira abate do último que bateu (`resolveKiller`; conta ponto para o time, também contra o monstro neutro). O evento `kill` traz `assistIds` e `assistGold`: feed "A abateu B (+C, D)" e aviso "Assistência! +75" para quem ajudou. O bot suporte, que não tira último golpe, ganha por elas.
- **Abates seguidos:** abates do mesmo herói com até **10 s** entre um e outro (`HeroRuntime.multiKill`/`lastKillAt`) viram **Abate duplo**, **triplo**, **quádruplo** e, de 5 em diante, **Massacre**: aviso para todos, linha no feed e som. O evento `kill` traz `multi`, `streak`, `bounty` e `victimStreak`. Esses avisos são importantes (`showNotice(..., true)` no `HudScene`): um aviso comum que chega enquanto eles estão na tela (subir de nível, por exemplo) espera eles acabarem.
- XP: minion melee 30, ranged 25, super 60, dividido entre os heróis aliados num raio de 600 px de onde ele morreu. Kill de herói: 60 + 20 × nível da vítima para quem matou.
- Nível: do 1 para o 2 custa 100 de XP e cada nível seguinte pede 45 a mais (100, 145, 190...; `xpToNextLevel`). Nível máximo 8. Cada nível dá +8% de HP, mana e dano (auto-ataque e habilidades).
- Respawn de herói: `5 s + 2 s × nível` e, a partir dos **5 min** de partida, mais 2 s por minuto, até 60 s (`RESPAWN`, `respawnSeconds` em `server/src/systems/heroLifecycle.ts`). No fim do jogo uma morte abre espaço para derrubar torre.
- O nexus também atira, com as mesmas regras de alvo das torres (números em `NEXUS`; `towerStats(tier)` em `shared/src/towers.ts` escolhe os da estrutura). Os bots evitam o alcance dele como o de uma torre (menos quando fecham a partida; ver *Bots*).
- **Base exposta** (`isBaseExposed` em `shared/src/towers.ts`, `NEXUS.exposed*`): o time que fica sem nenhuma torre de pé (só o nexus) tem o nexus causando **metade** do dano, e os minions inimigos causam o **dobro** no nexus dele (`towerAI.ts` e `minionAI.ts`). Quando cai a última torre, o evento `baseExposed { team }` vira aviso para os dois times ("Base exposta!") e linha no feed. Destrava as partidas em que só os dois nexus ficavam de pé.
- Torre prioriza, nesta ordem:
  1. herói inimigo que atacou um herói aliado dentro do alcance da torre;
  2. minion inimigo mais próximo;
  3. herói inimigo mais próximo.

### Heróis (14)

| Herói | Função | HP | Mana | Dano | Vel. ataque | Alcance | Vel. |
|---|---|---|---|---|---|---|---|
| **Alphonse** | melee/tank | 845 | 200 | 45 | 0.9/s | 50 | 140 |
| **Sonya** | ranged/burst | 585 | 400 | 35 | 0.8/s | 180 | 135 |
| **Kuru** | ranged/dps | 625 | 300 | 40 | 1.0/s | 200 | 145 |
| **Monjo** | ranged/suporte | 675 | 350 | 30 | 0.9/s | 170 | 135 |
| **Zedson** | melee/assassino | 650 | 250 | 50 | 1.1/s | 50 | 150 |
| **Yenji** | melee/lutador | 780 | 220 | 48 | 1.0/s | 55 | 145 |
| **Zord** | ranged/controle | 610 | 380 | 34 | 0.85/s | 175 | 135 |
| **Solane** | melee/suporte e tanque | 805 | 260 | 38 | 0.85/s | 60 | 140 |
| **Switch** | ranged/desgaste e anti-cura | 625 | 340 | 32 | 0.9/s | 170 | 135 |
| **Belzebu** | melee/lutador | 830 | 180 | 46 | 0.95/s | 55 | 145 |
| **Rocco** | ranged/dps | 600 | 290 | 38 | 0.95/s | 170 | 140 |
| **Nyx** | melee/assassina (selva) | 640 | 240 | 47 | 1.05/s | 55 | 150 |
| **Kraus** | melee/tanque | 870 | 230 | 44 | 0.85/s | 60 | 140 |
| **Naia** | ranged/suporte | 640 | 360 | 32 | 0.85/s | 175 | 135 |

O nome mostrado no jogo é o `displayName` em `HEROES` (`balance.ts`); o id (`heroType`), usado no código, nos assets e nos ícones, continua o antigo: Alphonse = `cavaleiro`, Sonya = `maga`, Kuru = `arqueiro`, Monjo = `monge`, Zedson = `ninja`, Yenji = `samurai`, Zord = `xama`, Solane = `princesa`, Switch = `envenenador`, Belzebu = `berserker`, Rocco = `malabarista`, Nyx = `coruja`, Kraus = `carcereiro` (Carcereiro, sprite SkeletonDemon), Naia = `guardia` (Guardiã das marés, sprite NinjaWater).

O Switch (Snake2), o Belzebu (Beast) e a Nyx (Owl2) usam folha de **monstro** do pacote (só andar, sem pose de ataque): o ataque vira um bote para a frente (`heroIsMonster` em `client/src/gfx/assets.ts`). Outros monstros podem virar herói do mesmo jeito.

Habilidades: **Q** desde o nível 1, **W** a partir do nível 3, **R** (ultimate) a partir do nível 5 (`SKILL_UNLOCK_LEVEL`).

| Herói | Q | W | R |
|---|---|---|---|
| **Alphonse** | *Investida*: avança 150 px e causa 80 a quem atropelar. CD 8 s, 40 mana | *Escudo*: absorve 150 de dano por 3 s. CD 14 s, 50 mana | *Golpe sísmico*: 200 de dano num raio de 130 em volta e atordoa 1,2 s. CD 40 s, 100 mana |
| **Sonya** | *Bola de fogo*: projétil até um ponto (alcance 500), 120 em área (raio 60). CD 6 s, 80 mana | *Geada*: área no ponto (alcance 500, raio 90), 60 de dano e 40% de lentidão por 2 s. CD 10 s, 70 mana | *Meteoro*: marca o chão (alcance 700, raio 140) e cai 1,3 s depois com 260 de dano. CD 45 s, 120 mana |
| **Kuru** | *Flecha perfurante*: linha de 300 px, 90 em todos atingidos. CD 7 s, 60 mana | *Passo ágil*: salto de 130 px (sem dano) e +40% de vel. de ataque por 3 s. CD 10 s, 40 mana | *Flecha do caçador*: flecha de 1200 px que atravessa minions e para no primeiro herói: 210 de dano e atordoa 1 s. CD 45 s, 100 mana |
| **Monjo** | *Palma curativa*: área no ponto (alcance 450, raio 90) que cura 100 os heróis aliados (ele incluso) e causa 60% disso aos inimigos. CD 7 s, 60 mana | *Bênção*: escudo de 100 por 3 s nele e nos aliados a até 250 px. CD 14 s, 70 mana | *Santuário*: área no ponto (alcance 500, raio 170) por 4 s; a cada 0,5 s cura aliados (50 HP/s) e deixa inimigos lentos. CD 45 s, 120 mana |
| **Zedson** | *Shuriken*: 420 px em linha, para no primeiro inimigo (herói ou minion) com 90 de dano. CD 6 s, 50 mana | *Bomba de fumaça*: teleporte até o cursor (máx. 220 px) e o próximo ataque básico em até 3 s causa +60. CD 12 s, 50 mana | *Marca da morte*: herói inimigo perto do cursor (até 150 px dele, alcance 450) — o Zedson aparece atrás dele e causa 150 + 25% do HP que falta ao alvo. CD 50 s, 100 mana |
| **Yenji** | *Corte em arco*: leque de 110° à frente, na direção do cursor (alcance 130), 90 em todos. CD 6 s, 45 mana | *Sede de batalha*: por 4 s cura 30% do dano que causar (auto-ataque e habilidades; estrutura não conta), aura vermelha. CD 14 s, 50 mana | *Mil cortes*: avança 300 px e volta ao ponto de partida, causando 140 em cada passada (até 280 em quem ficar no caminho). CD 40 s, 100 mana |
| **Zord** | *Raio em cadeia*: inimigo perto do cursor (até 120 px dele, alcance 500) leva 100 e o raio salta para mais 2 inimigos a até 200 px, cada salto com 75% do anterior. CD 7 s, 70 mana | *Raízes*: área no ponto (alcance 450, raio 85), 50 de dano e prende 1,5 s. CD 12 s, 70 mana | *Tempestade*: área no ponto (alcance 600, raio 160) por 3 s; a cada 0,5 s cai um raio com 40 em todos os inimigos dentro. CD 45 s, 120 mana |
| **Solane** | *Brado real*: onda em volta dela (raio 140), 60 de dano e lentidão por 1,5 s; ela ganha escudo de 60 + 30 por herói inimigo atingido por 3 s. CD 8 s, 50 mana | *Chamado da coroa*: feixe de luz em linha de 400 px que atravessa e causa 70 em todos; se acertou herói, ela avança até o último atingido, que fica preso pelo avanço + 0,5 s. CD 12 s, 60 mana | *Decreto real*: área no ponto (alcance 600, raio 160) que cai 0,6 s depois com 150 de dano; atordoa 1,5 s quem está no centro (raio 70) e deixa lento por 2 s o resto. CD 50 s, 110 mana |
| **Switch** | *Cuspe venenoso*: 400 px em linha, atravessa e para no 2º herói (`SKILLS.cuspeMaxHeroes`) ou no 3º minion (`SKILLS.cuspeMaxMinions`), contados à parte, com 50 de dano e veneno de 20/s por 4 s em cada um. CD 7 s, 60 mana | *Troca de pele*: avança 140 px e fica camuflado 1,5 s; no ponto de partida fica a casca (ver *Casca*). CD 14 s, 60 mana | *Erupção*: detona o veneno de todos os inimigos envenenados a até 800 px: 120 + 1,5 × o veneno que faltava, e cura reduzida por 6 s. Sem ninguém envenenado não sai. CD 45 s, 110 mana |
| **Belzebu** | *Salto brutal*: salta até o ponto (máx. 245 px) e, ao cair, causa 90 num raio de 100 e deixa lento 1 s. CD 9 s, 50 mana | *Grito aterrorizante*: inimigos a até 170 px ficam com medo (heróis 1 s, minions 2 s) e ele ganha +20% de velocidade por 2 s. CD 13 s, 60 mana | *Fúria imortal*: por 5 s o HP dele não cai abaixo de 1. CD 60 s, 100 mana |
| **Rocco** | *Faca bumerangue*: faca em linha até 420 px que volta até ele (onde ele estiver), atravessando tudo: 65 em cada inimigo na ida e 65 na volta. Herói pego nas duas passadas leva a volta como crítico (com o dano crítico dele), e ela ricocheteia. CD 7 s, 55 mana | *Pirueta*: avança 150 px, zera o tempo do auto-ataque e o próximo (em até 3 s) alcança +90 px. CD 10 s, 40 mana | *Leque de lâminas*: por 5 s, +25% de vel. de ataque e cada auto-ataque solta 2 facas em outros inimigos a até 250 px do alvo (heróis primeiro) com 50% do dano (cada uma sorteia o crítico; não ricocheteiam). CD 50 s, 100 mana |
| **Nyx** | *Rasante*: avança até 260 px e para no primeiro inimigo (herói, minion ou monstro): 75 de dano e **marca** por 4 s. O próximo auto-ataque ou habilidade dela no marcado gasta a marca: +50 de dano e cura 30 (crescem como as habilidades). Continua batendo nele. CD 7 s, 45 mana | *Voo*: levanta voo por 1,8 s, 50% mais rápida (`Hero.flyingUntil`), e o jogador guia como andando (clique, WASD, joystick): por cima de paredes, água e unidades, em linha reta (`heroPath`). Voando não ataca nem usa habilidade (com alvo, voa reto atrás dele e bate depois de pousar) e pode levar dano. No fim pousa no chão livre mais perto. CD 14 s, 60 mana | *Mergulho da meia-noite*: escolhe um ponto (até 900 px), sobe e fica **no ar** por 1,2 s (`Hero.airborneUntil`: não é alvo, não leva dano, não age; o time inimigo só vê a sombra onde ela vai cair) e cai lá: 180 num raio de 130, atordoa 0,8 s quem está no centro (raio 60) e deixa lento 1,5 s o resto. CD 55 s, 110 mana |
| **Kraus** | *Açoite*: chicotada da corrente num leque à frente (alcance 220, 70°), 80 de dano; cura 30% do dano que entrou em heróis (HP e escudo). CD 7 s, 45 mana | *Elo de ferro*: prende a corrente no herói inimigo perto do cursor (até 150 px dele, alcance 350) por 3 s (`World.tethers`). Se os dois passarem de 380 px, a corrente estica: o herói é **puxado** até 70 px dele e fica atordoado 1 s; se o tempo acabar sem esticar, ele fica lento por 1,5 s. Enquanto dura, o Kraus leva 20% menos dano desse herói, e o herói preso não se esconde em arbusto. CD 14 s, 70 mana | *Sentença*: herói inimigo perto do cursor (alcance 350) leva +20% de dano de todo o time do Kraus (heróis, minions, torres) por 5 s (`World.sentences`). Se morrer nesse tempo, o Kraus recupera 25% do HP máximo e a W volta. CD 55 s, 100 mana |
| **Naia** | *Jato d'água*: feixe de 380 px que atravessa tudo: 70 nos inimigos e cura 60 os heróis aliados do caminho; ao lançar, ela se cura com 60% disso. CD 8 s, 60 mana | *Bolha*: escudo de 90 por 3 s no herói aliado mais perto do cursor, a até 550 px (ela conta; `World.bubbles`; no toque, o aliado com menos vida). Quando o escudo quebra ou acaba, a bolha estoura e **empurra** os inimigos a até 120 px dele 130 px para longe. CD 13 s, 70 mana | *Maremoto*: onda de 550 px (meia largura 100) a 600 px/s: 150 de dano e **arrasta** cada inimigo junto até a linha do fim; no fim, lento 1,5 s. CD 55 s, 120 mana |

- **Passivas:** *Toxina* (Switch): o cuspe (ataque básico) em alvo envenenado garante pelo menos 1,5 s de veneno. *Fúria* (Belzebu): até +25% de dano (auto-ataque e habilidades) e +40% de vel. de ataque, crescendo em linha reta do HP cheio até 25% do HP (`rageLevel` em `shared/src/heroStats.ts`; aura vermelha que cresce). *Ricochete* (Rocco, `server/src/systems/malabarista.ts`): todo 3º auto-ataque em unidade e todo crítico pulam ao chegar para o inimigo mais perto do alvo (até 200 px; herói primeiro) com 50% do dano. A contagem vai em `Hero.passiveStacks` e aparece como facas girando em volta dele (laranja quando o próximo golpe pula). A faca que pula não crita de novo nem pula outra vez, conta roubo de vida e vampirismo, mas não as passivas de item do auto-ataque nem os Espinhos (`HitInfo.ricochet`); não sai de estrutura nem pula de minion para monstro neutro (nem de monstro para minion). *Olhos da noite* (Nyx, em `vision.ts`): herói inimigo num arbusto a até 300 px dela fica visível para o time dela (o normal é `BUSH.revealRadius`, 80 px). *Grilhões* (Kraus, `server/src/systems/carcereiro.ts`): cada auto-ataque ou habilidade dele num herói inimigo põe um grilhão (somem 4 s depois do último); no 3º o herói fica **preso** 1 s e não ganha grilhão por 6 s (`World.shackles`; elos de ferro acima da cabeça no cliente, `entities/UnitMarks.ts`). *Ressaca* (Naia, `server/src/systems/guardia.ts`): inimigo que ela empurra ou arrasta e bate em parede, água ou estrutura fica atordoado 1 s (deslocamento com `slam`; respingo no cliente).
- **Deslocamento** (empurrão e puxão; `server/src/systems/displacement.ts`, `World.displacements`, `Hero.knockUntil`/`Minion.knockUntil`): a unidade é levada até um ponto e, enquanto isso, não anda, não ataca e não usa habilidade (`isKnocked` entra em `isIncapacitated`; a habilidade pedida espera). Para no primeiro obstáculo (o grid tem as torres). Cancela o avanço e o retorno à base do herói; o caminho e o alvo voltam quando para. Não diminui com tenacidade. Monstros neutros, estruturas e a Nyx no ar não são deslocados; a Nyx voando passa por cima de paredes. Usado pelo Elo de ferro, pela Bolha e pelo Maremoto.
- **No ar** (Mergulho da Nyx, `Hero.airborneUntil`): fica fora de `skillTargets`, `applyDamage` não a fere (nem projétil que já vinha, nem veneno), conta como escondida (`isConcealed`) e é um deslocamento (`Dash.arriveAt` segura o fim até a hora de cair), então ela não recebe ordens. O cliente esconde o boneco para todos e mostra a sombra (`mergulhoAviso`).
- **Veneno** (`server/src/systems/poison.ts`, números em `SKILLS.poison*`/`cuspe*`): dano por segundo em pulsos de 0,5 s, que dá abate e ouro ao Switch. Não acumula: fica o mais forte, sem encurtar o que já havia. Envenenado recebe 40% menos de toda cura (habilidades, regeneração, roubo de vida, runa; `woundUntil`). Não pega em torres nem em monstros neutros. Não revela quem está no arbusto.
- **Casca** (`server/src/systems/decoys.ts`, `Decoy` no estado): para o time inimigo é o Switch parado (mesmo nome, nível, HP; também no minimapa); os aliados a veem igual (só o dono camuflado fica translúcido para eles). Quem o atacava passa a atacar a casca. Heróis podem clicar e atacar nela (`findUnit` acha cascas); o primeiro golpe estoura. Os monstros dos acampamentos que brigavam com ele também a tomam por ele e vão nela (`aggressors` em `camps.ts`). Torres, minions, o Ciclope e habilidades não a enxergam. Estoura com o golpe ou em 2,5 s, soltando uma nuvem de veneno (raio 90 por 2 s; quem sai fica envenenado mais 2 s). A **camuflagem** (`HeroRuntime.camoUntil`) esconde o herói até de perto e no alcance de torre; atacar ou usar habilidade a desfaz.

- **Voltar para a base** (tecla **B**, `server/src/systems/recall.ts`, `RECALL` no `balance.ts`): o herói fica parado canalizando **5 s** (`Hero.recallUntil`; anel no chão que se fecha, visto por todos, e escondido em arbusto continua escondido) e aparece no ponto de nascimento. Andar, atacar, ataque-movimento, habilidade, parar (S ou B de novo), levar dano (até no escudo, até do veneno), ficar atordoado ou com medo cancela; preso não. Não começa dentro da própria base. Os bots, recuando sem herói inimigo conhecido a até 750 px, sem minion batendo nem veneno e com a base a mais de 900 px a pé, voltam pelo retorno (`BOT.recall*`).
- **Consumíveis** (`CONSUMABLES` no `balance.ts`, `server/src/systems/consumables.ts`): comprados na loja (na base ou morto), carregados fora dos 4 espaços e usados pelas teclas numéricas. Não dá para vender. Por enquanto só a **Poção de vida** (tecla **1**): 50 de ouro, carrega até 3 (`Hero.potions`), cura 15 HP/s por 10 s (`Hero.potionUntil`, nos pulsos de 1 s da regeneração; reduzida pelo veneno), uma por vez, morrer corta. Beber não cancela o retorno. Os bots carregam 2 (compram com o ouro que sobra dos itens) e bebem abaixo de 55% do HP fora da base.
- Regeneração: 2 HP/s e 4 mana/s para todos (mais o que os itens derem). Dentro da própria base o herói recupera também 12% do HP e 8% da mana máximos por segundo (`REGEN.baseHpFractionPerSecond` e `baseManaFractionPerSecond`).
- **Skillshots em linha** (Flecha perfurante, Flecha do caçador, Shuriken, Chamado da coroa, Cuspe venenoso, Faca bumerangue, Jato d'água, Maremoto): velocidade (`*Speed`) e folga (`*Width`, somada ao raio do alvo) em `SKILLS`. São mais lentos e largos de propósito (650–850 px/s e folga de 20–26 px; a Flecha do caçador 1100), para dar para desviar e acertar. A mira arrastada do toque desenha a faixa com essa largura (`skillLinePadding` em `shared/src/skills.ts`). Os bots miram onde o alvo está, sem antecipar.
- Skills ferem heróis e minions inimigos, não estruturas. Dano, cura e escudo das habilidades ganham +8% por nível. Cura de habilidade aparece como "+N" verde (evento `heal`).
- Efeitos de status (`server/src/systems/status.ts`): **atordoado** não anda, não ataca e não usa habilidade (as ordens continuam valendo quando passa); **preso** (Raízes) não anda nem usa habilidade de deslocamento (`isMobilitySkill` em `shared/src/skills.ts`), mas ataca e usa as outras; **lento** anda 40% mais devagar (com a runa de velocidade junto, os dois se multiplicam); **escudo** absorve dano antes do HP; **com medo** (Grito, `server/src/systems/fear.ts`) foge de quem gritou a 50% da própria velocidade (`SKILLS.fearFleeSpeed`), deslizando nas paredes, sem atacar nem usar habilidade (`isIncapacitated` = atordoado, com medo ou sendo deslocado; as ordens voltam quando passa); **envenenado** perde HP aos poucos e recebe menos cura. Morrer limpa todos.

### Loja e itens
- Só dá para comprar e vender dentro da própria base (o retângulo atrás do muro, contornado em dourado no mapa) ou morto. Tecla **I** (ou botão "Loja" no toque).
- 4 espaços por herói. Vender devolve 50% do preço. Itens marcados como únicos só uma vez por herói.
- **Itens por classe** (em `ITEMS` no `balance.ts`): cada classe (Lutador, Assassino, Atirador, Mago, Tanque, Suporte) tem **3 itens iniciais** de 400–450 (dá para comprar um com o ouro do começo) e **uma melhoria de cada** (1400–1700 no total; únicas). As melhorias têm passiva (ver *Passivas das melhorias*).
  - Lutador: Machado de guerra (+12 dano, +80 HP) → Machado do carrasco (+30 dano, +250 HP); Lâmina sanguinária (+10 dano, +8% vampirismo) → Presa do sanguinário (+25 dano, +15% vampirismo); Martelo de ferro (+8 dano, +60 HP, -10% recarga) → Martelo trovejante (+22 dano, +200 HP, -20% recarga).
  - Assassino: Adaga serrilhada (+12 dano, +6 penetração) → Ceifadora (+28 dano, +15 penetração); Capuz das sombras (+8 dano, +15 velocidade) → Manto da emboscada (+20 dano, +25 velocidade); Lâmina curva (+8 dano, +4 penetração, -10% recarga) → Lâmina crepuscular (+22 dano, +8 penetração, -20% recarga).
  - Atirador: Arco curto (+15% vel. de ataque, +10% crítico) → Arco das três penas (+35%, +20%); Aljava ferina (+10 dano, +10% crítico) → Olho do falcão (+30 dano, +25% crítico, +40% dano crítico); Presa de morcego (+8 dano, +8% roubo de vida) → Presa da sanguessuga (+22 dano, +15% roubo de vida, +10% vel. de ataque).
  - Mago: Tomo antigo (+25 PH) → Grimório do grão-mago (+60 PH); Cristal de mana (+150 mana, +2 mana/s, +10 PH) → Cajado de cristal (+350 mana, +4 mana/s, +35 PH); Varinha de brasa (+20 PH, -5% recarga) → Pergaminho do feiticeiro (+45 PH, -10% recarga, +10% penetração mágica).
  - Tanque: Colete de couro (+100 HP, +15 armadura) → Carapaça de ouriço (+250 HP, +45 armadura); Manto da névoa (+100 HP, +15 RM) → Escudo do bastião (+300 HP, +40 RM); Gema vital (+200 HP) → Coração do colosso (+550 HP, +3 HP/s, -20% de controle).
  - Suporte: Pingente do peregrino (+3 mana/s, -10% recarga) → Relicário do guardião (+250 HP, +5 mana/s, -20% recarga); Cálice da aurora (+15 PH, +10% cura e escudo) → Flauta da harmonia (+35 PH, +20%); Estandarte de pano (+150 HP, -5% recarga) → Estandarte da vanguarda (+300 HP, -10% recarga).
  - **Botas** 300 (+25 velocidade) com 6 melhorias de 900 (uma por classe): Grevas do guerreiro (+12 dano, +5% vampirismo), Botas da firmeza (+15 RM, -25% de controle), Sapatilhas sombrias (+10 penetração), Botas do caçador (+20% vel. de ataque), Sandálias do sábio (-15% recarga), Botas aladas (+45 velocidade no total; as outras dão +35). Um par por herói (`group: "botas"`, `hasOtherOfGroup` em `shared/src/shop.ts`).
- **Passivas das melhorias** (texto em `passive` no item, números em `ITEM_PASSIVE` no `balance.ts`, regras em `server/src/systems/itemPassives.ts`; a loja mostra no detalhe): **Retalhar** (Machado do carrasco: auto-ataque em herói +4% do HP atual dele), **Frenesi** (Presa do sanguinário: abaixo de 40% do HP o vampirismo dobra; em `vampFraction`), **Pancada** (Martelo trovejante: depois de usar habilidade, o próximo auto-ataque em até 4 s causa +100% do dano base), **Colheita** (Ceifadora: último golpe em herói zera a recarga da Q e dá a velocidade do Grito por 2 s), **Emboscada** (Manto da emboscada: até 3 s depois de estar num arbusto, o primeiro auto-ataque +60), **Combo** (Lâmina crepuscular: habilidade e depois auto-ataque no mesmo herói em até 2 s, +60), **Tiro triplo** (Arco das três penas: todo 3º auto-ataque +50%), **Saciar** (Presa da sanguessuga: roubo de vida com o HP cheio vira escudo, até 100), **Amplificar** e **Fonte arcana** (Grimório: +25% no poder de habilidade total; Cajado: +2% da mana máxima em poder de habilidade; em `heroAbilityPower`), **Queimar** (Pergaminho: dano de habilidade queima 3% do HP máximo do alvo em 3 s, em pulsos de 0,5 s, `World.burns`; não acumula), **Espinhos** (Carapaça de ouriço: quem acerta auto-ataque nele leva 15 + 25% da armadura dele de dano mágico e cura reduzida por 2 s), **Aura gélida** (Escudo do bastião: heróis inimigos a até 150 px atacam 15% mais devagar), **Imolação** (Coração do colosso: heróis e minions inimigos a até 120 px levam 15 + 1% do HP máximo dele por segundo), **Sacrifício** (Relicário: herói aliado a até 400 px que cai abaixo de 25% do HP ganha escudo de 150 + 10% do HP máximo do dono, a cada 60 s), **Inspirar** (Flauta: aliado, não ele mesmo, curado ou com escudo das habilidades dele ganha +20% de vel. de ataque e +15 de dano por 4 s), **Aura** (Estandarte da vanguarda: heróis aliados a até 400 px, ele incluso, +10 de armadura e RM, sem somar entre estandartes) e **Andarilho** (Botas aladas: 5 s sem causar nem levar dano, +15% de velocidade). As que dependem de habilidade contam só o dano direto delas (`HitInfo.skill`, posto por `skillHit`), não veneno nem queimadura. Sem desenho próprio no cliente por enquanto: aparecem nos números de dano, no escudo e na velocidade.
- **Melhorias** (`upgradeFrom` no item): quem tem o item de origem troca por ela no mesmo espaço pagando só a diferença (não precisa de espaço livre); sem ele, paga o preço cheio num espaço livre. A loja mostra o preço a pagar (em verde quando é só a diferença). Cada herói tem uma lista de 4 itens finais (`HERO_BUILD` em `shared/src/builds.ts`): compra-se primeiro os itens de origem, na ordem da lista, e depois as melhorias (`nextBuildItem`, o que os bots compram).
- **Compra rápida** (`hud/QuickBuy.ts`, `quickBuyPick` em `shared/src/builds.ts`): na base ou morto, com a loja fechada, um botão com o próximo item da lista do herói (ícone, nome e o preço a pagar: verde se é só a diferença, vermelho se falta ouro); um clique ou toque compra, sem abrir a loja. Pula o que um item fora da lista impede (outro par de botas, espaços cheios). Sem ouro para o item, oferece poção até ter `SHOP.quickBuyPotions` (2); com a lista completa, poções até o máximo. Fica em cima dos itens do painel no PC e em cima da fileira de itens no toque. A compra passa pela loja (`ShopPanel.purchase`: som e aviso de erro).
- **Atributos de item além dos básicos** (`ItemBonus` no `balance.ts`): **chance de crítico** (limitada a 100%) e **dano crítico** (o auto-ataque crítico causa `CRIT.baseMultiplier` = 150% + os itens; o servidor sorteia com `World.random`, sem o bônus da Bomba de fumaça; o evento `hit` traz `crit` e o cliente mostra o número maior, em laranja, com "!"), **roubo de vida** (cura uma fração do dano dos auto-ataques), **vampirismo** (de todo dano, habilidades e veneno inclusos; os dois somam com a Sede de batalha e não valem em estrutura; `vampFraction` em `heroStats.ts`, aplicado em `applyDamage`), **poder de habilidade** e **força de cura e escudo** (curas e escudos das habilidades do herói, `healShieldMultiplier`). O aviso de último golpe não conta o crítico. Os bots contam o crítico médio nas contas de dano (`averageCritFactor`).
- **Armadura, resistência mágica (RM) e penetração** (`RESIST` no `balance.ts`, `resistDamageMultiplier` em `shared/src/heroStats.ts`, aplicada em `applyDamage`): todo golpe tem tipo (`HitInfo.type` em `server/src/world.ts`): **físico** (auto-ataques, torres, minions, monstros, golpe no chão do Ciclope e habilidades dos heróis físicos), **mágico** (habilidades dos heróis mágicos, veneno) ou **verdadeiro** (ignora as duas; só o `dev:damage`). O herói leva `100 / (100 + resistência)` do dano; a penetração do herói atacante tira um valor fixo da armadura (`armorPen`) ou uma fração da RM (`magicPen`), sem passar de zero. Só heróis têm armadura e RM (por enquanto só dos itens, sem valor base por herói); a redução de dano dos itens de tanque e da runa continua valendo, multiplicada depois.
- **Escala das habilidades com os itens** (`skillMultiplier` em `shared/src/heroStats.ts`, `SKILL_SCALING` no `balance.ts`): cada herói tem `skillType` em `HEROES`. As **físicas** (Alphonse, Kuru, Zedson, Yenji, Belzebu) ganham +0,8% por ponto de dano dos itens; as **mágicas** (Sonya, Monjo, Zord, Solane, Switch), +1% por ponto de poder de habilidade. Vale para dano, cura e escudo, junto com os +8% por nível. O lobby mostra o tipo no detalhe do herói.
- Redução de recarga somada limitada a 40%. **Redução de dano recebido** (vale contra tudo: auto-ataque, habilidades, torres, minions, monstros, veneno; `damageTakenMultiplier`, aplicada em `applyDamage`) somada limitada a 40%. **Tenacidade** (`crowdControlMultiplier`, aplicada em `stun`/`root`/`slow` de `status.ts` e no `fear`) limitada a 50%. HP/mana ganhos ao comprar entram também no atual.
- Atributos com nível e itens ficam em `shared/src/heroStats.ts` (servidor simula, cliente mostra); regras de compra em `shared/src/shop.ts`.

### IA dos minions
- Seguem os pontos da polyline da lane deles (`Minion.lane`) em direção à base inimiga (`server/src/systems/lanes.ts`), passando ao próximo a `MINION.waypointReach` px; o deslocamento lateral da onda fica perpendicular ao trecho. Depois de perseguir alguém, retomam pelo trecho da lane mais perto.
- Atacam o inimigo mais próximo dentro do raio de aggro (200 px), com prioridade minion > torre > herói, exceto quando um herói inimigo ataca um herói aliado próximo.
- Voltam à lane quando o alvo sai de alcance.
- Perseguem um herói por pouco tempo (160 px a partir de onde começaram) e depois o ignoram por 3 s. Se um minion inimigo entra no raio enquanto perseguem um herói, trocam para o minion.

---

## Controles e câmera (cliente)

- **Esquema de controle** escolhido no menu inicial (`client/src/input/controls.ts`, salvo no `localStorage`): **Mouse** (padrão, o que vem abaixo) ou **Teclado (WASD)**.
- **Clique direito:** mover / atacar alvo (menu de contexto do navegador desativado). Segurando o botão, o herói segue o cursor.
- **Q / W / R:** habilidades. Segurar a tecla mostra a mira como no toque (alcance e onde cai, ou a faixa do skillshot, até o cursor) e soltar lança no cursor (`keyAim` na `MatchScene`); clique direito, Esc ou S desistem, e apertar outra troca a mira. As que saem em volta do herói (Escudo, Golpe sísmico, Bênção...) lançam ao apertar. Vale também no esquema WASD (Q / E / R).
- **B:** voltar para a base (de novo: desiste). **1:** poção de vida (as próximas teclas numéricas ficam para outros consumíveis).
- **I:** abre/fecha a loja (Esc fecha).
- **Esc:** desiste da mira (Q/W/R segurada ou A armado); senão fecha a loja ou o relato; senão abre o **menu da partida** (`hud/GameMenu.ts`): Continuar, Render-se (apagado com o que falta para liberar: "libera em 7:55", "de novo em 1:30", "votação em andamento") e Sair da partida, que confirma ("Um bot fica com o seu herói até o fim") e volta ao menu inicial. A `MatchScene` não escuta o Esc: o HUD chama `cancelAim()` dela primeiro.
- **S:** parar.
- **A + clique esquerdo** (ataque-movimento): no inimigo, ataca ele; no chão, o herói anda até lá e ataca o inimigo mais próximo (herói, minion ou estrutura; nunca monstro neutro) que chegar a até o maior entre o alcance dele e `ATTACK_MOVE.acquireRadius` (250 px). Quando o alvo morre, procura outro ou volta a andar até o ponto; termina ao chegar ou com outra ordem. Servidor em `server/src/systems/attackMove.ts` (`World.attackMoves`). Com o A apertado o cursor vira mira, aparece o círculo de alcance e o botão esquerdo não arrasta a câmera; clique direito, Esc ou S desarmam. Só no esquema de mouse (no WASD o A anda). **Ataque rápido** (opção "A ataca no cursor" no menu inicial, só no esquema de mouse; `loadQuickAttack` em `input/controls.ts`, salvo no `localStorage`): apertar A já dá a ordem no ponto do cursor, sem clicar (segurar a tecla não repete); bom para kitar.
- **Controle WASD:** WASD (ou setas) anda enquanto a tecla estiver apertada; o servidor guarda a direção em `World.steer` e move o herói em `updateSteering` (`server/src/systems/movement.ts`), deslizando nas paredes. Apertar uma direção cancela caminho e alvo; clicar (esquerdo ou direito) no inimigo ataca sem parar de andar (ver *Auto-ataque e kite*); o clique direito no chão e no minimapa continuam andando. Habilidades em **Q / E / R** (o HUD mostra as teclas do esquema), sem tecla de parar. A câmera segue o herói; arrastar com o botão do meio solta ela e **Espaço** prende de novo. Sem predição: o atraso do servidor aparece mais que no clique.
- **Tab (segurar):** placar com todos os jogadores, em HTML (`hud/Scoreboard.ts`): retrato com o nível, nome e herói, K/D/A, ouro total (ouro na mão + preço dos itens, `netWorth` em `shared/src/shop.ts`) e os ícones dos itens; morto fica cinza. O mesmo placar aparece na tela de fim. **M:** liga/desliga o som.
- **Sinais (Alt ou G + botão esquerdo):** clique = sinal rápido ("Atenção aqui"; em cima de um inimigo, "Atacar" nele); arrastar abre a roda: cima Atacar, direita A caminho, baixo Recuar, esquerda Cuidado (`input/pingInput.ts`). Alt/G + clique no minimapa sinaliza ali. Não arrasta a câmera nem dá ordem (`CameraController.blockPan`). Vale nos dois esquemas.
- **F8** (ou o botão "Relatar problema" embaixo do placar): painel para relatar um problema (ver *Relatos de problema*).
- **Arrastar com o botão esquerdo ou do meio:** mover a câmera. **Scroll:** zoom (0.5×–2×). **Espaço:** centralizar no herói.
- **Câmera presa no herói** (opção no menu inicial, só no esquema de mouse; `loadCameraLock` em `input/controls.ts`, salvo no `localStorage`): a câmera acompanha o herói como no WASD e no toque; arrastar (ou clicar no minimapa) solta e **Espaço** prende de novo. **Y** liga/desliga na partida (salva a escolha e mostra um aviso).
- **Minimapa:** botão esquerdo (ou toque) leva a câmera até o ponto, e arrastar faz ela acompanhar; botão direito manda o herói andar até lá.
- Indicador visual de clique no chão.
- **Toque (celular/tablet):** liga sozinho em tela de toque (`client/src/input/touch.ts`; o menu inicial esconde a escolha mouse/WASD). Esquema de MOBA de celular, controles em `hud/TouchControls.ts` (cada dedo fica preso ao controle em que encostou, então dá para andar e lançar juntos):
  - **Joystick fixo** no canto inferior esquerdo: manda `moveDir` (o mesmo do WASD), em 32 direções e só quando muda; soltar para o herói.
  - **Atacar** (botão grande, canto inferior direito): herói inimigo no alcance (o com menos HP proporcional) > unidade mais perto no alcance (minion, estrutura, monstro) > herói até 250 px > minion/estrutura até 250 px (monstro neutro só no alcance; com o joystick apertado, fora do alcance só vale alvo até 60° para o lado de para onde ele anda, porque andando ele não persegue). O toque sai ao soltar o dedo (ou depois de 0,12 s segurado); segurando, escolhe de novo a cada 0,25 s. **Arrastar o Atacar mira** (foco; o dedo precisa andar 30 px para virar mira, para um toque tremido não virar mira): aparece o raio (o alcance, no mínimo 250 px) e o alvo mais perto do ponto mirado (até 90 px dele, `pickAimedTarget`) fica marcado; soltar ataca ele (sem ninguém perto do ponto, vale o alvo automático), soltar em Cancelar desiste. **Alvo travado** (como no Wild Rift; `touchLockId` na `MatchScene`, `pickLockedTarget` em `input/autoTarget.ts`): o alvo escolhido pela mira ou tocando nele no mapa fica travado (mira amarela de quatro cantos, `TargetMarker`); os toques seguintes no Atacar, o Atacar segurado e as habilidades tocadas vão nele até mirar de novo (mirar no vazio solta), ele morrer, sumir (arbusto, torre protegida) ou passar de `lockKeepRadius` (maior entre o alcance e 250 px, + 200 px). O botão Minion não usa nem mexe na trava. **Minion** (botão pequeno ao lado): minion ou monstro no alcance com menos HP (último golpe). Regras em `input/autoTarget.ts` (testadas); o servidor valida como sempre.
  - **Q/W/R** em arco em volta do ataque: **tocar** lança, no alcance, no herói que está levando o auto-ataque, senão no herói inimigo mais perto, senão no minion/monstro do auto-ataque, senão no mais perto (`pickSkillTarget`), na posição mais nova que o servidor mandou (não na desenhada, uns 100 ms atrás). **Antecipação:** as que viajam (Bola de fogo, Flecha perfurante, Flecha do caçador, Shuriken, Chamado da coroa, Cuspe venenoso, Salto brutal, Faca bumerangue, Rasante) e as que caem depois (Meteoro, Decreto real, Mergulho da meia-noite) miram onde o alvo vai estar quando o golpe chegar, pela velocidade dele nos últimos 200 ms (`SnapshotBuffer.velocity`), o tempo de voo/atraso (`skillHitTiming` em `shared/src/skills.ts`) e mais 50 ms de rede, até 1,2 s (`leadTarget` em `input/autoTarget.ts`). Mirando arrastado e no PC não antecipa. Deslocamento vai na direção do joystick, se apertado; as fugas (Passo ágil, Troca de pele, Pirueta) sem joystick vão para onde o herói está virado; o Voo da Nyx sai no toque e o joystick guia, nunca para o inimigo; sem alvo, para onde o herói está virado (a direção dos últimos 16 px andados, ou a do joystick; `updateHeading`); as curas do Monjo saem nele mesmo. **Arrastar** (a partir de 24 px, para um toque tremido não virar mira; a folga não conta no tamanho da mira, `skillAimDrag`) mostra a mira no mapa (área ou linha) e lança ao soltar; soltar em **Cancelar** (aparece acima do arco) desiste. As que saem em volta de si lançam no toque.
  - **Câmera presa no herói** e mais afastada que no PC: começa mostrando uns 520 px do mundo na altura (`touchZoom` em `camera/touchZoom.ts`, entre 0,6× e 1×); arrastar o dedo no mapa (num lugar sem botão; a câmera anda 1,35× o dedo, `touchPanSpeed`) ou no minimapa espia e, ao soltar, ela volta (`touchDrag = "peek"` no `CameraController`); pinça dá zoom. Tocar num inimigo no mapa ataca ele.
  - **Poção** e **voltar para a base**: botões redondos pequenos à esquerda do Q, acima da fileira de itens (quantas poções; a cura e a canalização enchem o anel).
  - **Sinais**: botão redondo acima, entre a poção e o retorno; tocar abre um leque com Recuar, Cuidado, Atacar e A caminho (tocar na opção, ou deslizar o dedo até ela, manda; tocar fora fecha). Saem onde o herói está; Atacar vai no alvo travado (ou no do auto-ataque), se houver.
  - Canto superior direito: Loja, Placar (o placar cobre o botão, então fecha pelo ✕ no canto de cima dele) e "···" (som, tela cheia quando o navegador deixa, menu da partida e relatar problema). Margens do entalhe do iPhone em `hud/safeArea.ts`. Com o celular em pé aparece um aviso para girar.
  - **Instalar como app (PWA):** `client/public/manifest.webmanifest` (tela cheia, deitado; ícones em `public/icons/`, feitos do rosto do Alphonse). O navegador só oferece instalar com HTTPS (a VPS); para testar na LAN, no celular ative a flag *Insecure origins treated as secure* (`chrome://flags` ou `brave://flags`) com o endereço `http://<ip>:5173`.

## HUD
- Nome e barra de HP (vermelho/azul por time) acima de cada herói, como na referência, com o nível numa caixinha à esquerda da barra; barra de mana abaixo para o próprio herói. O nome cresce com o zoom, mas nunca fica menor que 12 px na tela (`fitName` em `entities/HeroView.ts`), para dar para ler com a câmera afastada do toque.
- Barrinha de HP em minions e torres. **Aviso de último golpe:** a barra do minion inimigo ou do monstro de acampamento ganha um contorno branco quando um auto-ataque do próprio herói já mata (`heroAttackDamage` em `shared/src/heroStats.ts` e `isLethalHit` em `shared/src/epic.ts`, as mesmas contas do servidor, com a Bênção e a Fúria; desenho em `entities/unitBar.ts`). Não conta o bônus da Bomba de fumaça.
- Barra de HP com o escudo em branco; estrelas acima da cabeça (atordoado), gelo no chão (lento), raízes nos pés (preso), bolhas verdes (envenenado) e "!" roxo (com medo) em heróis e minions.
- Canto inferior (`hud/PlayerPanel.ts`): retrato (com o selo da runa do time, quando há), nível, HP (+escudo)/mana/XP, ouro, K/D/A, os 4 espaços de item com ícone e Q/W/R com o ícone da habilidade (a recarga escurece o ícone de cima para baixo e mostra os segundos; sem mana fica azulado; W e R apagados mostram o nível em que liberam) e, à direita, a poção (tecla 1, quantas tem) e o retorno (B), clicáveis.
- **HUD da partida no mesmo tema das telas** (Phaser): moldura de madeira (`NineSlice` da peça `ui/panel_dark.png`, igual à `panel.png` com o miolo escuro), células de inventário e botões do pacote (`hud/uiKit.ts`: `woodPanel`, `cellSlot`, `woodButton`, `TextButton`) no painel de baixo, na barra do topo, no minimapa, no quadro do toque, e nos botões de cima do toque. No toque, Q/W/R são redondos: o ícone recortado em círculo (`roundIconTexture`) dentro de um anel de madeira (dourado mirando), com a recarga numa fatia escura que diminui no sentido horário; Atacar e Minion usam o mesmo anel. Texturas carregadas em `preloadAssets` (`UI`, `itemTexture`, `skillTexture` em `gfx/assets.ts`). Todos os textos do Phaser usam a mesma fonte pixelada (`UI_FONT` em `theme.ts`); a `BootScene` espera ela carregar antes de abrir o menu.
- No toque o painel grande dá lugar a `hud/TouchStatus.ts`: quadro compacto (retrato, nível, HP/mana/XP, ouro, K/D/A) embaixo do minimapa, alinhado e com a largura da moldura dele (ao lado, se couber antes do placar), e os 4 itens embaixo, no meio (tocar abre a loja); a recarga fica nos botões. A barra do placar encolhe e os textos de ajuda somem.
- Loja em HTML por cima do jogo (`hud/ShopPanel.ts`): itens com ícone em abas por classe (Lutador, Assassino, Atirador, Mago, Tanque, Suporte e Utilidade, com as Botas e os consumíveis; `hud/shopLayout.ts`; abre na aba da função do herói, `HERO_CATEGORY`), cada item inicial seguido das melhorias dele, e um painel com o detalhe do item escolhido. Clicar escolhe; duplo clique, botão direito ou "Comprar" compram. Embaixo, os espaços do herói com o botão de vender.
- **Tema das telas em HTML** (menu, sala, loja, placar, relatos; CSS em `client/index.html`): moldura, botões e células de inventário do tema de madeira do Ninja Adventure (`public/assets/ninja/ui`, peças de 16 px recortadas em 9 fatias com `border-image` e ampliadas sem suavizar) e a fonte pixelada **Pixelify Sans** (`public/assets/fonts/PixelifySans.ttf`, Google Fonts, licença OFL em `OFL.txt`; trocou a `NormalFont` do pacote, que no celular ficava ilegível); os algarismos 0–9 vêm de `PixelDigits.ttf`, feito por `client/scripts/gen-digits-font.py` na mesma grade, porque o 5 dela parecia S: mesma família no CSS, com `unicode-range`). No quadro do toque os números ficam grandes e com contorno fino (contorno grosso fecha o miolo deles); o ouro e o K/D/A diminuem só se não couberem. Ícones dos itens em `ui/items/<id>.png` (`ui/icons.ts`; um teste confere que todo item tem ícone).
- Topo: placar de kills e relógio da partida, numa moldura de madeira; embaixo, o botão "Relatar problema".
- **Minimapa** (`hud/Minimap.ts`, contas em `hud/minimapLayout.ts`): chão do mapa, torres, minions, heróis (inimigo escondido em arbusto não aparece; o próprio com borda amarela), Ciclope (com o tempo até voltar quando está morto), monstros vivos dos acampamentos (pontinhos roxos), a runa (quadrado da cor do tipo, quando há uma, com contorno do time que está capturando) e o retângulo da câmera. Fica no canto inferior direito, ao lado do painel (se não couber, no canto superior direito, e o feed de abates desce para baixo dele); no toque, no canto superior esquerdo, com o feed embaixo dos botões da direita.
- Overlay de morte com contador de respawn; tela de vitória/derrota.
- **Resumo da morte** (`hud/DeathRecapPanel.ts`, linhas em `hud/deathRecapRows.ts`): enquanto o herói está morto, painel com quem abateu, o tempo para renascer e o dano que ele levou nos últimos `DEATH_RECAP.windowSeconds` (15 s), por fonte: uma linha por habilidade de cada herói (Q/W/R, auto-ataque, veneno, Queimar, Espinhos, Imolação, Ricochete), por torre, por tipo de minion e por monstro, com barra, golpes e tipo de dano (físico em laranja, mágico em azul). Conta o dano que entrou (HP e escudo, já com resistências; o golpe final só até zerar o HP). Some com a loja ou o placar abertos; o ✕ esconde até a próxima morte. Servidor em `server/src/systems/deathRecap.ts`: `applyDamage` registra cada golpe em herói (`World.damageTaken`) e `killHero` manda o evento `deathRecap`, que a room entrega só a quem morreu (e guarda o último para o relato de problema, `lastDeathRecap`). A origem vem em `HitInfo.tag`: `skillHit` usa a habilidade sendo resolvida (`World.castSlot`, `withCastSlot`); `castSkill` marca com ela o que a habilidade deixa agindo depois (projétil, avanço, queda com atraso, área no chão; `markCastOrigin`) e os sistemas põem de volta quando eles agem.

## Sinais (pings)
- Tipos em `shared/src/pings.ts` (`PING_KINDS`): **sinal** ("Atenção aqui"), **atacar**, **recuar**, **cuidado** e **caminho** ("A caminho"). Não mudam nada na partida.
- Servidor (`server/src/systems/pings.ts`, `acceptPing`): vale morto também; no máximo 3 sinais a cada 3 s por jogador (`PING`); alvo que não existe, morto ou herói inimigo escondido em arbusto vira só o ponto; alvo válido manda a posição dele. A room entrega a mensagem `ping` só aos clientes do time de quem sinalizou.
- Cliente: marcador no mapa (`entities/PingMarker.ts`: anéis no chão, ícone e o nome de quem sinalizou, acompanhando a unidade marcada) por 3 s, anel pulsando no minimapa, linha no feed e som (`ping`; `pingAlert` para Recuar e Cuidado, gerados por script). Cores e ícones em `gfx/pingStyle.ts`.

## Relatos de problema (testes entre amigos)
- Durante a partida, **F8** ou o botão "Relatar problema" (embaixo do placar, também no toque) abre `hud/ReportPanel.ts`: categoria (Bug, Balanceamento, Controles, Visual ou som, Outro), texto e print da tela (opcional). O jogo continua rodando por trás e as teclas digitadas no painel não chegam ao jogo.
- Ao abrir, o cliente tira o print e manda `report:mark`; o servidor guarda a partida como está naquele momento. O envio vai por **HTTP** (`POST /report` no servidor do jogo, `server/src/reports.ts`), porque o WebSocket do Colyseus só aceita mensagens de até 4 KB.
- O servidor só aceita de quem está numa sala aberta, no máximo 1 a cada 10 s e 30 por jogador (`REPORT` em `protocol.ts`), e grava em `REPORTS_DIR` (padrão `packages/server/reports/`, fora do git): `<data>_<sala>_<jogador>.json` com o texto, o resumo (herói, nível, posição, relógio), os últimos acontecimentos da partida (abates, torres, runas, Ciclope, níveis), o estado inteiro da partida e as informações do navegador (tela, FPS, câmera e os últimos erros do console, em `client/src/debug/errorLog.ts`); e `<mesmo nome>.jpg` com o print.

## Lobby
- Tela inicial: campo de nome + botões **Criar sala** / **Entrar com código**.
- Sala com código curto (ex.: `K7QF`), escolha de formato, time e herói e botão "Pronto" (sempre à vista, preso embaixo). Os times ficam dos lados, com o retrato do herói de cada um (borda verde = pronto); no meio, a grade de retratos (cantinho azul/vermelho = alguém daquele time já escolheu; selo da função no canto de baixo, a classe da loja em `HERO_CATEGORY`, ícones em `ui/roles/<classe>.png`) e o detalhe do herói: boneco andando, função, atributos, passiva e Q/W/R com ícone (`ui/skills/<herói>_<slot>.png`). Passar o mouse num retrato mostra o herói sem escolher; clicar escolhe.
- **Formato:** a sala nasce **2v2**; o dono (quem criou, marcado com ★; se ele sair, passa para outro) escolhe de 1v1 a 4v4 (`lobby:format { teamSize }`; o lobby mostra qual mapa o formato usa). Cada time aceita no máximo esse número e a sala recusa quem entrar além de `2 × formato`. Mudar o formato desmarca o "Pronto" de todos e não pode deixar um time acima do limite.
- A partida começa quando todos marcam pronto (mínimo 2 jogadores, 1 por time). **As vagas que sobrarem viram bots** (`fillWithBots` em `server/src/systems/lobby.ts`, mesma IA de `heroBot.ts`), cada um com um herói que ninguém do time dele escolheu (no mapa de 2 lanes, do papel que ele pegou; ver *Papéis*) e um nome sorteado da lista `BOT_NAMES` (`server/src/systems/botNames.ts`; sem repetir nem pegar o nome de um jogador; acabando a lista, vira "Bot N"). Bot que joga de Solane é sempre o **Balonelson** (`SOLANE_BOT_NAME`, homenagem a um amigo), nome que nenhum outro bot usa. Ex.: 3 amigos num 2v2 → 2 contra 1 + bot.
- Link para compartilhar: `?sala=K7QF` já abre o menu com o código preenchido.
- **Lane** ("Você vai", `lobby:lane { lane }`, `Hero.lanePick`, `lanePicks` em `shared/src/map/gameMap.ts`): cada jogador diz onde pretende jogar no mapa do formato: **Cima**/**Baixo** (2 lanes) ou **Lane** (1 lane), **Selva** ou **Tanto faz** (padrão). Aparece ao lado do herói na lista do time; não desmarca o "Pronto"; some se o formato mudar para um mapa sem aquela lane. Os bots usam para se dividir (ver *Bots*).
- Trocar de time ou de herói desmarca o "Pronto". Depois que a partida começa, a sala é trancada (só quem caiu pode voltar).
- Reconexão: se a conexão cair, o SDK tenta voltar sozinho; se a página for recarregada, o token salvo em `sessionStorage` leva de volta à mesma sala. Na partida, um bot assume o herói enquanto ele está fora (ver abaixo).
- **Quem cai, sai ou fica parado** (`server/src/systems/leaver.ts`, números em `LEAVER` no `balance.ts`): a room registra os humanos quando a partida começa (`registerHuman`) e avisa das quedas, voltas, saídas e comandos; `updateLeavers` roda no tick. **Caiu:** o herói para e, `LEAVER.botAfterSeconds` (5 s) depois, um bot assume (`takeOverHero` em `heroBot.ts`, `BotRuntime.takeover`, `Hero.botControlled`); a sala espera a reconexão por `LEAVER.reconnectSeconds` (180 s) e, se ele voltar, o bot solta o herói onde estiver (`releaseHero`). **Saiu** (ou não voltou a tempo): o herói fica com o bot até o fim. **Parado:** sem mandar comando por `LEAVER.afkWarnSeconds` (90 s, contando só com o herói vivo e conectado), chega o aviso "Você vai virar bot em 30 s" (evento `afkWarning`, só para ele) e, em `LEAVER.afkBotSeconds` (120 s), o bot assume; qualquer comando da partida (`onCommand` na room) devolve o controle. O bot joga no papel da escolha de lane do lobby (no mapa de 2 lanes, o livre que mais combina se ela já está ocupada). O evento `botTakeover` vira linha no feed ("Ana caiu: um bot assumiu", "Ana voltou") e aviso para o próprio jogador; o nome ganha "(bot)" em cima do herói e no placar. No lobby, sair continua apagando o herói.
- **Papéis** (mapa de 2 lanes; `shared/src/roles.ts`, `BotRuntime.role`): como nos MOBAs, **top** (sozinho na lane de cima), **dupla no bot** (dano + suporte) e **selva**. 4v4: top, dano, suporte e selva; 3v3: top, dano e selva (`teamRoles`). Os humanos ficam com o que escolheram no lobby (Cima = top, Baixo = dano ou suporte conforme o herói, Selva) e quem escolheu "Tanto faz" conta no papel livre que mais combina com o herói dele; os bots pegam os que sobraram (`rolesLeftForBots`) e um herói do papel (`ROLE_HEROES`; `heroForRole` em `lobby.ts`): top com lutadores e tanques (Alphonse, Yenji, Belzebu, Kraus; com chance `BOT.roleSituationalChance`, Solane, Switch ou Zedson), selva com assassinos, lutadores e tanques (Zedson, Yenji, Belzebu, Alphonse, Nyx; situacional Kraus), dano com atiradores e magos (Kuru, Sonya, Zord, Switch, Rocco; situacional Naia) e suporte de cura, tanque ou dano (Monjo, Solane, Alphonse, Zord, Naia, Kraus; situacionais Switch e Sonya). No log da sala aparece o papel de cada bot. No mapa de 1 lane não há papéis.
  - **Selva** (`jungle` em `heroBot.ts`): depois de lutar, runa, Ciclope e o acampamento em que já está, faz **gank** num herói inimigo brigando com um aliado a até `BOT.gankRadius` (fora da torre dele, sem estar em menor número), limpa acampamentos a até `BOT.jungleCampRadius` (preferindo os do próprio lado, `BOT.jungleInvadePenalty`) e, sem nenhum vivo, espera no que volta primeiro se faltar até `BOT.jungleWaitSeconds` (no começo vai direto para o acampamento); machucado, volta para a base. Sem nada disso, ajuda na lane com menos gente. Com um aliado na selva (humano ou bot), os outros bots deixam para ele os acampamentos do próprio lado.
  - **Suporte**: com o parceiro de lane (aliado que não é suporte nem da selva) a até `BOT.supportStickRadius`, não tira último golpe e fica `BOT.supportBehind` px atrás dele. O Monjo (em qualquer papel) cura com a Palma o aliado abaixo de `BOT.healAllyBelowHp` e solta a Bênção quando um aliado perto dele está brigando machucado.
  - **Lanes**: cada lane espera os papéis dela (top 1; bot 2 no 4v4, 1 no 3v3) e o rebalanceamento (`assignBotLanes`) compara a gente a mais ou a menos que o esperado; quem troca de lane fica com o papel dela (top ou dano; o suporte continua suporte). O bot da selva não conta.
- **Bots** (`server/src/systems/heroBot.ts`): no mapa de 2 lanes se dividem entre as lanes pelos papéis (`assignBotLanes`, `BotRuntime.lane`: os humanos aliados contam pela lane em que estão ou, fora de uma lane (na base, na selva), pela que escolheram no lobby, e quem escolheu Selva não conta; a cada `BOT.laneAssignMs` redividem e só trocam com `BOT.laneRebalanceGap` de diferença); acompanham a onda da lane deles (esperando escondidos num arbusto quando há um ao lado do ponto de espera), farmam, brigam, usam Q/W/R, capturam runas, fazem o Ciclope com um aliado, limpam acampamentos quando não há minion para farmar (só os que a conta de dano diz que aguentam, contando os filhos do Slime, sem herói inimigo à vista perto; com um aliado na Selva, humano ou bot, deixam para ele os do próprio lado), empurram torre, **fecham a partida** (`closeOutTarget`/`closeOut`: com o nexus inimigo vulnerável, o time com vantagem, ou seja, mais aliados vivos que inimigos vivos ou renascendo em até `BOT.closeOutRespawnSeconds`, e o bot com `BOT.closeOutMinHp` de vida, vão no nexus antes de farmar, sem recuar pelos minions que nascem ali. Entram no alcance sem minion aliado na frente se não há inimigo vivo ou se ganham a **corrida do nexus** (`canTakeNexus`: o tempo para derrubá-lo com o dano dos aliados a até `BOT.closeOutGroupRadius` vezes o dano dele cabe em `BOT.closeOutWinMargin` da vida deles acima de `BOT.fleeHp`); senão, esperam 1 minion apanhando. Herói inimigo a até `BOT.closeOutBaseRadius` do nexus defende a base: sem ganhar a corrida, os bots voltam para a onda; ganhando, vão no defensor mais fraco à vista antes do nexus. Antes de entrar, esperam fora do alcance o aliado vivo mais perto por até `BOT.closeOutWaitMs`), recuam quando estão machucados (pelo retorno, se for seguro), bebem poção e compram itens na base ou mortos. Leitura do mapa em `server/src/systems/botMap.ts`: distâncias a pé (campos de distância de `DistanceField`, em `shared/src/pathfinding/`, até base, runa, acampamentos e covil), recuo pela rota até a base (sem bater em parede nem cair no rio), rotas com custo extra (`findPath(..., { extraCost })`) para não passar debaixo de torre inimiga desprotegida e, fugindo ou machucado, longe dos heróis inimigos; fugindo de um perseguidor, despistam num arbusto do caminho e esperam escondidos (`BOT.juke*`); e lembram por `BOT.memoryMs` onde viram um inimigo que sumiu num arbusto (contam com ele na runa, nos acampamentos e no Ciclope, e não esperam naquele arbusto).
- **Modo dev solo:** com `DEV_SOLO=1` no servidor (copie `packages/server/.env.example` para `.env.development`), dá para começar com 1 jogador; os bots completam os dois times no formato da sala. `DEV_BOT_HERO` fixa o herói de todos os bots (padrão: sorteado); `DEV_BOT=0` troca os bots por um boneco parado. Os limites de decisão ficam em `BOT` no `balance.ts`. Também ficam disponíveis as mensagens `dev:damage { targetId }` (1000 de dano), para testar torres e fim de partida, e `dev:level` (sobe o próprio herói um nível, para testar W e R). No `pnpm dev` a sala fica no console do navegador como `__room` (ex.: `__room.send("dev:level")`). `DEV_MONSTER_SECONDS` faz o Ciclope nascer nesse segundo da partida, em vez de aos 3:00.

---

## Marcos de desenvolvimento

Implementar **em ordem**, um marco por vez. Cada marco precisa rodar e ser testável antes de começar o próximo.

1. **Setup**: monorepo pnpm, client (Vite + Phaser) e server (Colyseus) subindo com `pnpm dev`; cliente conecta e loga o `sessionId`.
2. **Mapa e câmera**: mapa gerado renderizado com tileset placeholder, câmera com arraste e zoom.
3. **Movimento em rede**: clique direito → servidor calcula A* → herói anda; 2 abas do navegador se veem em tempo real com interpolação.
4. **Combate básico**: auto-ataque entre heróis, HP sincronizado, morte e respawn.
5. **Torres e nexus**: torres atacam, invulnerabilidade em ordem, vitória/derrota.
6. **Minions**: ondas, IA de lane, separação entre unidades, last hit dá ouro.
7. **Heróis e skills**: os 3 heróis com a Q, cooldown e mana.
8. **Lobby**: criar/entrar por código, escolha de time e herói, pronto, reconexão.
9. **HUD completo e polimento**: HUD final, sons simples, feedbacks de dano (números flutuantes).
10. **Deploy**: Dockerfile, Node servindo o cliente, instruções para subir na VPS com Caddy (HTTPS/WSS).

## Convenções

- TypeScript `strict`. Sem `any` exceto em borda de lib.
- Números de balanceamento **somente** em `shared/src/balance.ts`.
- Sistemas do servidor como funções que recebem o estado: `update(state, dt)`, testáveis sem a room.
- Nada de lógica de jogo dentro de cenas do Phaser; a cena só desenha e envia comandos.
- Commits pequenos, um por marco ou sub-etapa.
- Comentários e textos de UI em português.

## Comandos esperados

```
pnpm install
pnpm dev            # sobe client (http://localhost:5173) e server (ws://localhost:2567) juntos
pnpm build
pnpm typecheck
pnpm test
pnpm gen:map        # regera packages/shared/maps/lane.json a partir do gerador
pnpm sim --formato 2 --partidas 30 --minutos 30   # partidas só de bots em lote (ver abaixo)
pnpm stats --formato 2 --humanos                  # resumo dos registros de partida (ver abaixo)
pnpm --filter server start
```

### Jogar na rede local (LAN)

1. No PC que hospeda: `DEV_SOLO=0` em `packages/server/.env.development` e `pnpm dev`.
2. O Vite mostra o endereço "Network" (ex.: `http://192.168.15.7:5173`). Os amigos na mesma Wi-Fi abrem esse endereço; o cliente acha o servidor do jogo no mesmo IP, porta 2567.
3. O Windows precisa deixar o `node.exe` receber conexões no perfil da rede em uso (Pública ou Privada). Se os amigos não conseguirem entrar, é a primeira coisa a conferir.

Variáveis de ambiente: `SERVER_PORT` (servidor, padrão 2567; não usar `PORT`, que ferramentas de dev exportam para o Vite), `VITE_SERVER_URL` (cliente, padrão `http://<host atual>:2567`), `DEV_SOLO` (servidor), `REPORTS_DIR` (servidor, pasta dos relatos de problema; no deploy, deixar num volume do Docker), `MATCHES_DIR` (servidor, pasta dos registros de partida; também num volume), `GAME_VERSION` (servidor, versão gravada no registro; padrão `dev`).

## Fora do escopo do MVP (não implementar ainda)
Mais de 2 lanes, habilidade E, fog of war e sentinela de visão (já planejados em `docs/plano-nevoa-e-sentinela.md`, para fazer depois), matchmaking automático, contas e login, persistência em banco, app mobile nativo, anti-cheat além da validação básica, predição de movimento no cliente.
