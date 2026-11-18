# MOBA 2D — Especificação do Projeto

Jogo MOBA 2D top-down em pixel art, jogado no navegador, feito para partidas casuais entre amigos (2v2 até 5v5). Visual de referência: mapa em tiles visto de cima (grama, pedra, água), torres nas lanes, heróis com nome e barra de vida acima da cabeça, câmera com arraste para mover e scroll para zoom.

## Objetivo do MVP

Protótipo jogável: **1 lane, 2 times, torres, minions, 3 heróis, lobby por código de sala**. Priorizar o jogo funcionando em rede, deixando o polimento para depois.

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
   - `attack { targetId }`: clique direito em um inimigo
   - `cast { slot: "Q", x?, y?, targetId? }`
   - `stop {}`
4. **Validação no servidor:** checar alcance, cooldown, mana e se a unidade está viva, e descartar comandos inválidos.
5. **Cliente:**
   - Todas as entidades, inclusive o próprio herói, são **interpoladas** entre snapshots (~100 ms de buffer; buffer menor para o próprio herói).
   - **Sem predição no MVP.** A resposta imediata vem do indicador de clique. Só adicionar predição se o teste real mostrar que precisa.
6. A lógica que precisa rodar igual nos dois lados (A*, constantes, dados dos heróis, schemas) fica em `packages/shared`.
7. **Valores que mudam com o tempo vão como horário, não como contador** (`qReadyAt`, `respawnAt`), para não gerar patch a cada tick. O cliente calcula o restante.
8. **Reconexão:** `allowReconnection` por 20 s; o herói fica parado enquanto o jogador está fora.

## Rooms

- **Uma room só: `MatchRoom`**, que começa em `phase: "lobby"` e passa para `"playing"` e `"ended"`.
- O `roomId` é o próprio código curto da sala (ex.: `K7QF`); entrar é `joinById(codigo)`.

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

Unit (base): id, team, x, y, hp, maxHp, dead
Hero extends Unit: name, heroType, ready, connected, mana, maxMana, level, xp, gold,
                   kills, deaths, qReadyAt, respawnAt, targetId
Minion extends Unit: kind ("melee" | "ranged"), lane, targetId
Tower extends Unit: tier ("outer" | "inner" | "nexus")
Projectile: id, kind ("tower" | "ranged" | "fireball" | "arrow"), x, y, targetId,
            targetX, targetY, ownerTeam, speed
```

---

## Regras do jogo (MVP)

### Mapa
- Grid de tiles 32×32, mapa de **100×30 tiles** (3200×960 px), **uma lane horizontal** de pedra no meio.
- Por time: 2 torres + 1 nexus. A base azul fica à esquerda e a vermelha à direita.
- Posições aproximadas (coluna do tile): nexus 5, inner 20, outer 38; o lado vermelho é espelhado (61, 79, 94). Isso deixa uns 300 px de zona neutra entre as torres externas.
- Camada de colisão (`collision`) usada pelo servidor para gerar o grid do A*.
- Água e paredes bloqueiam a passagem; a lane de pedra é o caminho dos minions.

### Movimento e colisão
- A* no grid de tiles, com suavização do caminho por linha de visão.
- Unidades não entram no A*. Elas se separam com um empurrão suave no servidor para não se empilharem.
- Habilidades de deslocamento (Investida) param ao encontrar um tile bloqueado.

### Condição de vitória
Destruir o nexus inimigo. Torres precisam ser derrubadas em ordem (outer → inner → nexus); uma torre fica invulnerável enquanto a anterior estiver de pé.

### Valores iniciais (em `shared/src/balance.ts`, fáceis de ajustar)

| Entidade | HP | Dano | Alcance (px) | Vel. ataque | Velocidade |
|---|---|---|---|---|---|
| Torre | 2000 | 120 | 220 | 1.0/s | — |
| Nexus | 3000 | — | — | — | — |
| Minion melee | 300 | 15 | 40 | 1.0/s | 90 px/s |
| Minion ranged | 200 | 20 | 160 | 0.8/s | 90 px/s |

- Ondas de minions: a cada **30 s**, 3 melee + 2 ranged por time.
- Ouro: 20 por last hit em minion, 300 por kill de herói, 150 por torre (para o time inteiro). Sem loja no MVP: o ouro serve de placar.
- XP: minion melee 30, ranged 25, dividido entre os heróis aliados num raio de 600 px de onde ele morreu. Kill de herói: 60 + 20 × nível da vítima para quem matou.
- Respawn de herói: `5 s + 2 s × nível`.
- Torre prioriza, nesta ordem:
  1. herói inimigo que atacou um herói aliado dentro do alcance da torre;
  2. minion inimigo mais próximo;
  3. herói inimigo mais próximo.

### Heróis (MVP: 3)

| Herói | Função | HP | Mana | Dano | Vel. ataque | Alcance | Vel. | Skill Q |
|---|---|---|---|---|---|---|---|---|
| **Cavaleiro** | melee/tank | 650 | 200 | 45 | 0.9/s | 50 | 140 | *Investida*: avança 150 px na direção e causa 80 de dano a quem atingir. CD 8 s, 40 mana |
| **Maga** | ranged/burst | 450 | 400 | 35 | 0.8/s | 180 | 135 | *Bola de fogo*: projétil até um ponto (alcance 600), 120 de dano em área (raio 60). CD 6 s, 80 mana |
| **Arqueiro** | ranged/dps | 480 | 300 | 40 | 1.0/s | 200 | 145 | *Flecha perfurante*: linha de 300 px, 90 de dano em todos atingidos. CD 7 s, 60 mana |

- Regeneração: 2 HP/s e 4 mana/s para todos.
- Skills ferem heróis e minions inimigos, não estruturas. O dano da Q também ganha +8% por nível.
- Nível: +1 a cada 100 de XP, +8% de HP e dano por nível, nível máximo 6 no MVP.

### IA dos minions
- Seguem waypoints da lane em direção à base inimiga.
- Atacam o inimigo mais próximo dentro do raio de aggro (200 px), com prioridade minion > torre > herói, exceto quando um herói inimigo ataca um herói aliado próximo.
- Voltam à lane quando o alvo sai de alcance.
- Perseguem um herói por pouco tempo (160 px a partir de onde começaram) e depois o ignoram por 3 s. Se um minion inimigo entra no raio enquanto perseguem um herói, trocam para o minion.

---

## Controles e câmera (cliente)

- **Clique direito:** mover / atacar alvo (menu de contexto do navegador desativado). Segurando o botão, o herói segue o cursor.
- **Q:** skill (mira no cursor).
- **S:** parar.
- **Tab (segurar):** placar com todos os jogadores. **M:** liga/desliga o som.
- **Arrastar com o botão esquerdo ou do meio:** mover a câmera. **Scroll:** zoom (0.5×–2×). **Espaço:** centralizar no herói.
- Indicador visual de clique no chão.
- **Toque (celular/tablet):** liga sozinho em tela de toque (`client/src/input/touch.ts`). Toque curto no mapa anda/ataca; arrastar com um dedo move a câmera; pinça dá zoom. A câmera segue o herói até o jogador arrastá-la (o botão "Herói" religa). Botões no canto inferior direito (`hud/TouchControls.ts`): Q (toque liga a mira e o próximo toque no mapa lança), Parar, Herói, Placar, Som e Tela cheia (quando o navegador deixa). Com o celular em pé aparece um aviso para girar.

## HUD
- Nome e barra de HP (vermelho/azul por time) acima de cada herói, como na referência; barra de mana abaixo para o próprio herói.
- Barrinha de HP em minions e torres.
- Canto inferior: retrato, HP/mana, ícone da Q com cooldown, ouro e nível.
- Topo: placar de kills e relógio da partida.
- Overlay de morte com contador de respawn; tela de vitória/derrota.

## Lobby
- Tela inicial: campo de nome + botões **Criar sala** / **Entrar com código**.
- Sala com código curto (ex.: `K7QF`), escolha de time e herói e botão "Pronto".
- A partida começa quando todos marcam pronto (mínimo 2 jogadores, 1 por time). Times podem ficar desbalanceados no MVP.
- Link para compartilhar: `?sala=K7QF` já abre o menu com o código preenchido.
- Trocar de time ou de herói desmarca o "Pronto". Depois que a partida começa, a sala é trancada (só quem caiu pode voltar).
- Reconexão: se a conexão cair, o SDK tenta voltar sozinho; se a página for recarregada, o token salvo em `sessionStorage` leva de volta à mesma sala. O herói espera 20 s parado e depois sai da partida.
- **Modo dev solo:** com `DEV_SOLO=1` no servidor (copie `packages/server/.env.example` para `.env.development`), dá para começar com 1 jogador e entra um **bot** no outro time (`server/src/systems/heroBot.ts`): acompanha a onda, farma, briga, usa a Q, empurra torre e recua quando está machucado. `DEV_BOT_HERO` escolhe o herói dele (padrão: sorteado); `DEV_BOT=0` troca o bot por um boneco parado. Os limites de decisão ficam em `BOT` no `balance.ts`. Também fica disponível a mensagem `dev:damage { targetId }` (1000 de dano), para testar torres e fim de partida pelo console do navegador.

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
pnpm --filter server start
```

### Jogar na rede local (LAN)

1. No PC que hospeda: `DEV_SOLO=0` em `packages/server/.env.development` e `pnpm dev`.
2. O Vite mostra o endereço "Network" (ex.: `http://192.168.15.7:5173`). Os amigos na mesma Wi-Fi abrem esse endereço; o cliente acha o servidor do jogo no mesmo IP, porta 2567.
3. O Windows precisa deixar o `node.exe` receber conexões no perfil da rede em uso (Pública ou Privada). Se os amigos não conseguirem entrar, é a primeira coisa a conferir.

Variáveis de ambiente: `SERVER_PORT` (servidor, padrão 2567; não usar `PORT`, que ferramentas de dev exportam para o Vite), `VITE_SERVER_URL` (cliente, padrão `http://<host atual>:2567`), `DEV_SOLO` (servidor).

## Fora do escopo do MVP (não implementar ainda)
Loja e itens, jungle, múltiplas lanes, W/E/R, fog of war, matchmaking automático, contas e login, persistência em banco, app mobile nativo/PWA, anti-cheat além da validação básica, predição de movimento no cliente.
