# Plano: melhorias até o beta online

**Situação:** em andamento (etapas 1 e 2 feitas; 3.1 a 3.3, 4.1 a 4.5, a etapa 5, o 6.1 a 6.3 e o 6.5 feitos; o 6.4 ficou para depois; 3.4 e 3.5 ficaram para depois). Saiu da análise geral do projeto: código, relatos de problema,
uma partida jogada no navegador e partidas simuladas só com bots. Cada passo é um commit (ou poucos),
seguindo a ordem das etapas. Ao terminar um passo, marcar `[x]` no resumo e atualizar o `CLAUDE.md` na
seção que ele muda. Números novos vão para `shared/src/balance.ts` (ou `protocol.ts`), como sempre.

## Prioridades

1. **Medir antes de mudar.** O registro de cada partida em JSON vem primeiro: é a régua do ritmo, do
   balanceamento dos 14 heróis e do próprio beta.
2. **Partidas que terminam.** Hoje uma em cada três partidas de bots não acaba.
3. Depois, **gameplay**, **HUD**, **som e visual** e as **telas**.
4. **Subir para a VPS é a última etapa.** Até lá, tudo é testado em casa e na rede local.

**Esforço:** **P** = poucos arquivos, um commit, sem decisão de design em aberto (~meio dia) ·
**M** = servidor, cliente e testes, 2 a 4 commits (~1 a 3 dias) · **G** = sistema novo ou várias
etapas, precisa de teste com gente (~1 semana ou mais).

## Ponto de partida (medido em 2026-11-22)

- 881 testes passando (93 arquivos).
- **21 partidas 2v2 só de bots** (mapa de 1 lane): 14 terminaram, entre 12:34 e 25:27 (mediana ~16:30).
  7 passaram de 30:00, e em todas as que foram conferidas só os dois nexus estavam de pé. Vitórias:
  azul 9 × 5 vermelho (sem vantagem clara de lado).
- **4v4 só de bots:** aos 20:00 o vermelho só tinha o nexus e ninguém fechava a partida.
- **Servidor:** no 4v4 com 8 bots, o tick custa ~1,3 ms em média (p99 de 11 ms, pico de 55 ms; o
  limite é 50 ms). No 2v2, ~0,25 ms. Banda: ~67 kbps por jogador no 4v4 e ~30 no 2v2.

## Resumo

| Passo | O quê | Esforço |
|---|---|---|
| **1. Medição** | | |
| [x] 1.1 | Registro de partidas em JSON | M |
| [x] 1.2 | Estatísticas por jogador (dano, cura, minions) | M |
| [x] 1.3 | `pnpm sim`: partidas só de bots em lote | P |
| [x] 1.4 | `pnpm stats`: resumo dos registros | P |
| **2. Partidas que terminam** | | |
| [x] 2.1 | Fim de jogo que não trava (bots que fecham + base exposta) | M |
| [x] 2.2 | Bot assume quem caiu ou ficou parado | M |
| [x] 2.3 | Render-se e menu Esc | M |
| **3. Gameplay** | | |
| [x] 3.1 | Assistências (K/D/A) e abate roubado pela torre | M |
| [x] 3.2 | Partida contra bots e dificuldade dos bots | M |
| [x] 3.3 | Um herói de cada por time e botão Aleatório | P |
| [ ] 3.4 | Elixires (ouro de fim de jogo) | M |
| [ ] 3.5 | Passivas dos 8 heróis iniciais | G |
| **4. HUD e controles** | | |
| [x] 4.1 | Limpeza do HUD, F1 e câmera de quem está morto | P |
| [x] 4.2 | Dicas de habilidade e ficha do herói | M |
| [x] 4.3 | Placar completo e ping | P |
| [x] 4.4 | Barras de vida legíveis | P |
| [x] 4.5 | Configurações | M |
| [ ] 4.6 | Loja com Recomendados | P |
| [ ] 4.7 | Chat rápido | M |
| **5. Som e visual** | | |
| [x] 5.1 | Música | P |
| [x] 5.2 | Morte, renascer e subir de nível | P |
| [x] 5.3 | Nexus explodindo no fim | P |
| [x] 5.4 | Tela de carregamento | P |
| **6. Telas** | | |
| [x] 6.1 | Menu inicial novo, Como jogar e Créditos | M |
| [x] 6.2 | Tela de fim com estatísticas | M |
| [x] 6.3 | Jogar de novo na mesma sala | M |
| [ ] 6.4 | Dicas da primeira partida | M |
| [x] 6.5 | Lobby: chat, tirar da sala e botões | P |
| [ ] 6.6 | Pesquisa no fim da partida | P |
| **7. Preparação para o lançamento** | | |
| [ ] 7.1 | Versão do cliente × servidor | P |
| [ ] 7.2 | Limite de mensagens e nomes | P |
| [ ] 7.3 | Picos de CPU dos bots | M |
| [ ] 7.4 | Textos de produção | P |
| [ ] 7.5 | Nome definitivo do jogo | P |
| [ ] 7.6 | Celulares e aviso de privacidade | P |
| [ ] 7.7 | Salas públicas (só se o beta for aberto) | M |
| **8. Deploy na VPS (por último)** | | |
| [ ] 8.1 | Node serve o cliente; cliente no mesmo domínio | P |
| [ ] 8.2 | Docker e Caddy | M |
| [ ] 8.3 | Operação: status, logs e cópia dos registros | P |
| [ ] 8.4 | Beta fechado, depois aberto | — |

---

## Etapa 1 — Medição

### 1.1 Registro de partidas em JSON (M)

- `server/src/matchLog.ts` monta e grava o registro. O tipo `MatchLog` fica em `shared/src/matchLog.ts`,
  para o `pnpm stats` e os testes usarem o mesmo.
- Grava uma linha por partida em `MATCHES_DIR` (padrão `packages/server/matches/`, fora do git como
  `reports/`), num arquivo por dia: `AAAA-MM-DD.jsonl`, com `appendFile`.
- Quando grava:
  - no fim da partida, onde a room já trata o fim (`endHandled`);
  - no `onDispose`, se a partida ainda estava rolando (motivo `abandonada`, quando todos os humanos saíram).
- `World.endReason` guarda o motivo do fim (`nexus`, `rendicao` ou `abandonada`); `endMatch` em
  `structures.ts` passa a recebê-lo.
- **Conteúdo:**
  - partida: id (sala + horário), versão (7.1), sala, formato, mapa, modo e dificuldade dos bots
    (3.2), início e fim, duração, vencedor, motivo e abates por time;
  - linha do tempo: cada estrutura que caiu (id, time, tier, lane, segundo), cada abate (segundo,
    quem, vítima), Ciclope (segundo, time), runas (segundo, tipo, time) e a virada;
  - por jogador: nome, se é bot, herói, time, escolha de lane, papel do bot, nível, abates, mortes,
    ouro total (`netWorth`), itens e poções.
- O `paceSummary` (`pace.ts`) passa a ler deste mesmo objeto, e o log do console continua igual.
- **Testes:** registro de uma partida simulada (campos, durações, bots marcados) e de uma abandonada.
- **Pronto quando:** toda partida, com gente ou só bots, gera uma linha legível.

### 1.2 Estatísticas por jogador (M)

- `server/src/systems/matchStats.ts` guarda `World.stats` (por herói). Fica só no servidor e não entra
  no patch de cada tick.
- **Ganchos:**
  - `applyDamage`: o valor que entrou (`landed`, já com resistências) soma no dano em heróis, em
    estruturas ou em minions e monstros de quem bateu, e no dano recebido de quem levou;
  - `healHero`: cura dada, separada entre aliados e ele mesmo;
  - `shield` (`status.ts`) e os escudos das passivas: escudo dado a aliados;
  - `rewardMinionKill` e `killMonster`: últimos golpes em minions e monstros;
  - `killHero` e `updateRespawn`: tempo morto.
- `Hero.cs` (minions e monstros abatidos pelo último golpe) entra no fim do schema, porque o placar
  (4.3) mostra durante a partida. O resto só vai no registro e na tela de fim (6.2).
- O registro (1.1) ganha essas colunas.
- **Testes:** um por gancho, e a soma bate com os eventos `hit` e `heal` de uma partida de teste.

### 1.3 `pnpm sim` (P)

- `server/scripts/sim.ts`, a partir do benchmark usado na análise: roda N partidas só de bots, com
  formato, mapa e limite de minutos escolhidos.
- Grava no mesmo formato do 1.1, em `matches/sim/`, com modo `sim`.
- Imprime: duração (mediana e p90), quantas passaram do limite, vitórias por lado, custo do tick
  (média, p99 e máximo) e tamanho médio do patch.
- Sem semente: os bots sorteiam com `Math.random`, então a comparação é por amostra grande (30 ou mais).
- **Pronto quando:** `pnpm sim --formato 2 --partidas 30` responde em poucos minutos.

### 1.4 `pnpm stats` (P)

- Lê os `.jsonl` (reais ou de simulação) e mostra:
  - partidas por formato e modo; duração (mediana e p90); motivo do fim; primeira torre; nível e ouro
    médios no fim;
  - por herói: escolhas, taxa de vitória, K/D/A, dano e cura médios, sempre com o tamanho da amostra.
- Filtros: período, formato, só humanos e só simulação.
- **Pronto quando:** um comando responde "quanto dura o 2v2?" e "qual herói ganha demais?".

## Etapa 2 — Partidas que terminam

### 2.1 Fim de jogo que não trava (M)

**Diagnóstico:**

- Os bots farmam antes de empurrar: o passo 6 (farmar) vem antes do 7 (torre) em `think`.
- Eles só batem em estrutura com 2 minions aliados apanhando dela (`BOT.minTankers`) e evitam o
  alcance dela (`isUnsafe`).
- Perto do nexus inimigo sempre há minion nascendo, e quem renasce aparece na frente do nexus.
- **Bots fecham a partida.** Quando o nexus inimigo está vulnerável, há vantagem e não há inimigo vivo
  perto da base dele:
  - priorizam o nexus em vez de farmar;
  - entram no alcance com 1 minion aliado, ou sem nenhum se não houver inimigo vivo;
  - esperam o aliado mais próximo para ir juntos.
  
  Vantagem é ter mais heróis vivos ou os inimigos com `respawnAt` ainda longe (`BOT.closeOut*`).
  Inimigos vivos na base fazem o bot voltar para a onda e esperar.
- **Base exposta** (`NEXUS.exposed*` no `balance.ts`): quando um time fica sem nenhuma torre de pé, o
  nexus dele passa a causar metade do dano e os minions inimigos causam o dobro nele.
  - Aviso "Base exposta!" para os dois times e linha no feed.
  - Nas partidas travadas os dois nexus ficavam expostos, e então quem pega um abate fecha.
- **Medir antes e depois** com `pnpm sim` (50 partidas 2v2 e 20 4v4).
  - Meta nos bots: nenhuma partida passando de 30:00 e mediana do 2v2 abaixo de 15 min.
  - Nos jogos de verdade, acompanhar pelo 1.4. O alvo continua ~10 min no 2v2.
- **Testes:**
  - o bot ataca o nexus vulnerável quando tem vantagem e não ataca em desvantagem;
  - a base exposta muda o dano do nexus e o dos minions nele;
  - o aviso sai uma vez por time.

**Feito (2026-11-23).** Duas mudanças em relação ao desenho acima, vistas nas partidas travadas:

- Esperar 1 minion na frente travava: no fim de jogo as ondas se anulam no meio e quase nunca chegam
  ao nexus. Agora o bot entra sem minion também quando o grupo ganha a **corrida do nexus**
  (`canTakeNexus`, mesma ideia da conta do Ciclope: tempo para derrubá-lo × dano dele cabe na vida do
  grupo, com folga `BOT.closeOutWinMargin`).
- Um defensor sozinho, com pouca vida, perto do nexus bloqueava o fechamento num 2 contra 1. Agora,
  com vantagem e ganhando a corrida, os bots vão no defensor mais fraco à vista antes do nexus; sem
  ganhar a corrida, voltam para a onda, como planejado.

Medido com `pnpm sim` (limite de 30 min; o "antes" é o commit `9bd01bf`):

| | Antes | Depois |
|---|---|---|
| 2v2 (50 partidas): passaram de 30:00 | 18 | **0** |
| 2v2: mediana / p90 das que terminaram | 17:32 / 26:44 | **14:54** / 21:54 |
| 4v4 (20 partidas): passaram de 30:00 | 0 | 0 |
| 4v4: mediana / p90 | 17:54 / 21:45 | 16:35 / 22:01 |
| Tick 2v2: média / p99 / máximo | 0,20 / 1,75 / 26,6 ms | 0,18 / 1,47 / 24,8 ms |
| Tick 4v4: média / p99 / máximo | (medição contaminada) | 0,80 / 6,41 / 62,9 ms |

O pico de 63 ms no 4v4 é o mesmo problema já previsto no 7.3. O alvo de ~10 min no 2v2 com gente
continua para acompanhar pelo `pnpm stats`.

### 2.2 Bot assume quem caiu ou ficou parado (M)

Hoje, quem cai por mais de 20 s some da partida (`onLeave` apaga o herói) e o time fica com um a menos.

- **Caiu:**
  - o bot assume o herói `LEAVER.botAfterSeconds` (5) depois de cair;
  - o `allowReconnection` sobe de 20 s para `LEAVER.reconnectSeconds` (180);
  - se o jogador voltar, o bot sai e ele retoma o herói onde estiver;
  - se não voltar (`onLeave`), o herói fica com o bot até o fim.
- **Parado:** a room guarda o último comando de cada cliente. O tempo só conta com o herói vivo e a
  partida rolando.
  - Após `LEAVER.afkWarnSeconds` (90) sem comandos, aparece o aviso "Você vai virar bot em 30 s".
  - Em `LEAVER.afkBotSeconds` (120), o bot assume.
  - Qualquer comando devolve o controle.
- `takeOverHero` / `releaseHero` em `heroBot.ts`:
  - cria o `BotRuntime` com lane e papel pela escolha do lobby (`lanePick`);
  - marca `Hero.botControlled` (fim do schema), para o cliente mostrar "(bot)" no nome e no placar.
- No lobby, sair continua apagando o herói, como hoje.
- O registro (1.1) ganha, por jogador: desconexões, se o bot assumiu e por quantos segundos.
- **Testes:** cair → o bot assume em 5 s; reconectar devolve o controle; ficar parado; sair no meio
  deixa o bot até o fim; morto não conta como parado.

### 2.3 Render-se e menu Esc (M)

- **Votação** (`SURRENDER` no `balance.ts`):
  - mensagem `surrender { yes }`, a partir de `minMinutes` (8);
  - a votação dura `voteSeconds` (30) e passa com todos os humanos conectados do time a favor;
  - bots não votam, e um time só de bots não se rende;
  - recusa ou tempo esgotado encerram a votação, com `cooldownSeconds` (120) até a próxima do mesmo time.
- Se passar, `endMatch(world, outroTime, "rendicao")`.
- `MatchState.endReason` entra no fim do schema, para a tela de fim (6.2) dizer "o time vermelho se rendeu".
- O evento `surrender` (início, voto, passou, falhou) vai só para o time que está votando.
- **Menu Esc:**
  - no PC, Esc fecha o que estiver aberto (loja, relato) e, sem nada aberto, abre o menu;
  - no toque, o menu fica no "···";
  - itens: Continuar, Render-se (com o tempo que falta para liberar), Sair da partida (confirma:
    "seu herói vira bot", 2.2) e, depois, Configurações (4.5) e Controles (4.1).
- **Painel da votação:** fica no topo, com Sim/Não clicáveis e o tempo correndo.
- **Testes:** antes do tempo mínimo recusa; precisa de unanimidade; tempo esgotado; intervalo entre
  votações; time só de bots não se rende; o motivo vai para o registro.

## Etapa 3 — Gameplay

### 3.1 Assistências (M)

- **Regra** (`ASSIST` no `balance.ts`): quando um herói morre, ganha assistência cada herói do time
  de quem abateu (menos ele) que:
  - causou dano na vítima nos últimos `windowSeconds` (10), o que o registro do resumo da morte
    (`World.damageTaken`) já tem; ou
  - curou ou deu escudo em quem abateu nesse tempo (`World.recentSupport`, novo).
- **Recompensa:**
  - quem abateu continua com 300 mais a recompensa da sequência;
  - os assistentes dividem `goldPool` (150);
  - cada assistente a até `XP.shareRadius` ganha `xpFraction` (0,5) do XP do abate.
  
  Isso põe mais ouro no jogo: acompanhar a duração no 1.4.
- **Abate roubado:** se quem matou foi torre, minion ou monstro e um herói inimigo bateu na vítima
  nos últimos 10 s, o abate é do último herói que bateu.
- **Estado e cliente:**
  - `Hero.assists` entra no fim do schema;
  - o evento `kill` ganha `assistIds`;
  - feed: "A abateu B (+C, D)"; aviso "Assistência! +75" para quem ajudou;
  - placar (4.3), tela de fim (6.2) e registro mostram K/D/A.
- O bot suporte, que não tira último golpe, passa a ganhar pelas assistências.
- **Testes:** janela de tempo, divisão do ouro e do XP, assistência por cura ou escudo, abate roubado
  da torre, a vítima não dá assistência ao próprio time.

**Feito (2026-11-23).** Como planejado; o placar (Tab), o painel de baixo e o quadro do toque já
mostram K/D/A, e o `pnpm stats` também. O abate roubado de um monstro neutro passa a contar ponto
para o time de quem bateu. Medido com `pnpm sim` (40 partidas 2v2, limite de 30 min): mediana
14:35 e p90 19:37 (antes 14:54 e 21:54), 1 passou de 30:00 (antes 0 em 50): o ouro a mais não
alongou as partidas.

### 3.2 Partida contra bots e dificuldade (M)

Hoje só dá para jogar sozinho com `DEV_SOLO=1` no `.env`.

- **Modo da sala**, escolhido ao criar: `client.create(ROOM_NAME, { name, mode })` e
  `onCreate(options)`.
  - "Com amigos" é o de hoje.
  - "Contra bots": todos os humanos no time azul, o vermelho só de bots, e dá para começar com 1
    jogador. Amigos podem entrar pelo código e jogar juntos contra os bots.
- As regras passam a ser da sala (`LobbyRules` da room) no lugar do `DEV_SOLO` global. Os atalhos
  `dev:*` continuam presos ao `.env`.
- Enquanto o menu novo (6.1) não sai, o menu de hoje ganha o botão "Contra bots".
- **Dificuldade** (`BOT_DIFFICULTY` no `balance.ts`):
  - o dono escolhe no lobby (`lobby:bots { difficulty }`, `MatchState.botDifficulty`);
  - vale para os bots dos dois times, também na sala de amigos.

  | | Fácil | Normal (hoje) | Difícil |
  |---|---|---|---|
  | Pensa a cada (`thinkMs`) | 500 ms | 250 ms | 200 ms |
  | Mira antecipada nos skillshots | não | não | sim (`leadTarget` sai de `client/src/input/autoTarget.ts` para `shared`) |
  | Usa a habilidade quando pode | 60% | sempre | sempre |
  | Topa briga a partir de (`fightMinHp`) | 65% | 50% | 40% |
  | Persegue sob torre para matar | não | não | sim, se mata antes de levar 2 tiros |

- O lobby mostra o modo e a dificuldade, e o registro (1.1) grava os dois.
- **Testes:** começar sozinho no modo contra bots; os times certos; cada dificuldade muda o ritmo, a
  mira e a decisão de brigar.

**Feito (2026-11-23).** Como na tabela. O "usa a habilidade 60%" virou: quando decide usar uma
habilidade pronta, o fácil recusa 40% das vezes e só pensa nela de novo 1,5 s depois (sorteando a
cada pensamento, o atraso seria pequeno demais para se notar). O `DEV_SOLO` continua valendo como
atalho de desenvolvimento (começar sozinho também na sala de amigos, além dos `dev:*`), e o
`pnpm sim` ganhou `--dificuldade`. Medido com `pnpm sim` (2v2, só bots dos dois lados, então mede
o ritmo e não a força contra gente): fácil 16:13 de mediana (21 de 25 terminaram), normal 15:03
(24 de 25), difícil 14:23 (27 de 30). Tick igual nos três (média ~0,2 ms, p99 ~1,6 ms).

### 3.3 Um herói de cada por time e botão Aleatório (P)

- `setHeroType` recusa herói que um aliado já escolheu. O outro time pode repetir.
- Ao trocar de time com um herói que já existe no time novo, o jogador fica com um herói livre e
  desmarca o "Pronto".
- No lobby, o retrato escolhido por um aliado fica apagado.
- Botão "Aleatório": sorteia entre os livres.
- **Testes:** recusa, troca de time, aleatório só entre os livres.

**Feito (2026-11-23).** Como planejado. Quem entra na sala também fica com um herói livre do time
(antes todos nasciam Alphonse). O "Aleatório" é sorteado no servidor (`lobby:randomHero`), para dois
aliados clicando juntos não caírem no mesmo, e não repete o herói atual. Os bots (`DEV_BOT_HERO`)
continuam podendo repetir.

### 3.4 Elixires (M)

Com 4 espaços, a build fecha em ~5.400 de ouro e depois disso o ouro sobra.

- **Dois elixires** na aba Utilidade da loja (`ELIXIRS` no `balance.ts`; números iniciais a calibrar):
  - **Elixir de força:** +12% de dano no auto-ataque e nas habilidades;
  - **Elixir de ferro:** +20 de armadura e de RM e +8% de HP máximo.
- **Regras:**
  - preço 400;
  - bebido na compra: não ocupa tecla nem espaço, e assim não briga com a tecla 2 da sentinela do
    plano da névoa;
  - dura 3 min e não sai ao morrer;
  - um de cada tipo por vez (comprar de novo renova);
  - só na base ou morto, como a loja.
- `Hero.elixirForceUntil` e `Hero.elixirIronUntil` entram no fim do schema, com selo no retrato (como o
  da runa) e uma aura discreta.
- Bots compram quando a lista deles fecha.
- Generaliza a compra de consumíveis (hoje `buyConsumable` só conhece a poção), o que adianta o passo
  1 da sentinela.
- **Testes:** compra, efeito, duração, renovação, morrer não tira, `netWorth`.

### 3.5 Passivas dos 8 heróis iniciais (G; M a cada dupla)

Só os 6 heróis mais novos têm passiva. Os 8 primeiros (Alphonse a Solane) parecem básicos perto deles.

- **Pente fino como nos heróis novos:** para cada herói, 2 opções; você escolhe; uma dupla por vez,
  com teste, texto no lobby e na ficha (4.2) e visual quando a passiva tiver estado.
- **Ponto de partida** (a passiva não repete o tema das 3 habilidades):
  - **Alphonse** — *Resoluto*: +armadura e RM por herói inimigo a até 300 px (até 3).
  - **Sonya** — *Fluxo arcano*: acertar herói com habilidade tira 1 s da recarga das outras duas.
  - **Kuru** — *Pés leves*: auto-ataque em herói dá +15% de velocidade por 1,5 s (kite).
  - **Monjo** — *Chi*: auto-ataque em herói inimigo tira 0,5 s da recarga da Palma curativa.
  - **Zedson** — *Golpe duplo*: a cada 6 s, o próximo auto-ataque golpeia duas vezes.
  - **Yenji** — *Foco*: cada auto-ataque seguido no mesmo herói dá +4% de dano (até 5); trocar de alvo zera.
  - **Zord** — *Condução*: inimigos lentos ou presos levam +10% do dano dele.
  - **Solane** — *Desafio real*: herói inimigo que ela acerta fica marcado, e o próximo golpe de um
    aliado nele causa dano a mais.
- **Ordem:** os heróis mais escolhidos primeiro, pelo 1.4.

## Etapa 4 — HUD e controles

### 4.1 Limpeza do HUD, F1 e câmera de quem está morto (P)

- Sai do canto de cima a linha "Sala · zoom · som" (a câmera já vai no relato de problema) e o bloco
  de ajuda.
  - No lugar, um "F1: controles" pequeno, que some depois da primeira partida.
  - F1 (e o menu Esc) abre o painel com os controles do esquema em uso (mouse ou WASD).
- Antes da primeira aparição, o covil mostra "Ciclope desperta em X" (hoje mostra "volta em").
- Morto: Espaço (ou um toque no retrato de um aliado, no placar) leva a câmera aos aliados vivos.

**Feito (2026-11-23).** Como planejado. O painel de controles tem uma versão para o toque também
(aberta pelo menu da partida). Espaço morto passa de um aliado vivo ao próximo; se o acompanhado
morre, a câmera vai ao seguinte, e ao renascer volta ao próprio herói. A dica ("Espaço: ver os
aliados") aparece no resumo da morte. No placar, só o do toque recebe o toque, então o do Tab não
leva a câmera.

### 4.2 Dicas de habilidade e ficha do herói (M)

- Os textos de `HERO_INFO` (hoje em `LobbyScene.ts`) vão para `client/src/ui/heroInfo.ts`, usado pelo
  lobby, pelo HUD e pelo Como jogar (6.1).
- **PC, passando o mouse:**
  - em Q/W/R: nome, descrição, recarga e mana atuais (com a redução dos itens) e o dano, a cura ou o
    escudo no nível e com os itens de agora (`skillMultiplier`);
  - no retrato: a passiva;
  - nos itens: nome, atributos e passiva (o mesmo texto da loja).
- **Toque:**
  - tocar no retrato do quadro (`TouchStatus`) abre a ficha do herói, com a passiva e Q/W/R com os
    mesmos números;
  - o toque nos botões de habilidade não muda.

**Feito (2026-11-23).** Como planejado. Os números de cada habilidade (`skillAmounts` em
`ui/heroInfo.ts`) seguem as contas do servidor: dano, cura e escudo com nível, itens e força de cura
e escudo, e os secundários (dano da Palma nos inimigos, escudo do Brado por herói, veneno do Cuspe,
marca do Rasante, cura do Jato); ficam de fora os bônus do momento (Bênção do Ciclope, Fúria). O
lobby mostra os mesmos números no nível 1, e os heróis sem passiva dizem "Sem passiva." (a 3.5
preenche). A ficha do toque fecha no ✕, num novo toque no retrato ou no Esc.

### 4.3 Placar completo e ping (P)

- Colunas: K/D/A (3.1), minions (1.2), tempo para renascer de quem está morto (aliados e inimigos) e
  ping. No título de cada time, as torres derrubadas.
- **Ping:**
  - a mensagem `rtt` vai e volta a cada 2 s (o nome `ping` já é dos sinais);
  - o cliente mostra o valor num canto e manda junto na próxima, e o servidor guarda em `Hero.ping`
    (fim do schema) para o placar;
  - a mira antecipada do toque passa a usar o atraso medido (hoje `AIM_LATENCY_MS = 50`, pensado para
    rede local).

**Feito (2026-11-23).** Como planejado. O tempo para renascer aparece por cima do retrato de quem
está morto, em vez de numa coluna. O ping fica no canto de baixo à direita da barra do placar, na cor
do atraso (verde até 80 ms, amarelo até 150), e no placar bots mostram "—". A mira do toque soma o
ping de ida e volta a um tick (`aimLatencyMs`); antes da primeira medida continua 50 ms.

### 4.4 Barras de vida legíveis (P)

- Marcas a cada 100 de HP (mais grossas a cada 500).
- Rastro do dano: um pedaço claro que encolhe em ~0,4 s.
- A barra do próprio herói fica verde; os outros heróis continuam na cor do time.
- Minions e monstros ganham só o rastro.

**Feito (2026-11-23).** Como planejado. O rastro é dourado pálido (o branco já é do escudo) e, no
herói, acompanha HP + escudo, então dano no escudo também deixa rastro. As marcas finas somem quando
ficariam a menos de 3 px umas das outras (HP alto), e ficam só as de 500. Torres ficaram sem rastro.

### 4.5 Configurações (M)

- `client/src/settings.ts` guarda tudo no `localStorage`, como o `controls.ts`. O painel HTML abre no
  menu inicial e no menu Esc.
- **Opções:**
  - volume geral, de efeitos e de música (5.1);
  - controles: esquema, "A ataca no cursor" e câmera presa (saem do menu inicial);
  - tremor de tela (hoje fixo em algumas habilidades);
  - tamanho do HUD (90, 100 ou 115%);
  - dicas da primeira partida (6.4);
  - mostrar o ping.
- "M" continua sendo o mudo rápido.

**Feito (2026-11-23).** Como planejado, com três ajustes. O volume da música fica para a 5.1 (não há
música ainda, e um controle que não faz nada confundiria). "Dicas da primeira partida" liga e
desliga, por enquanto, o "F1: controles" do canto; a 6.4 usa a mesma opção. O esquema de controle
trocado no meio da partida vale a partir da próxima (as teclas são ligadas ao criar a cena); o resto
vale na hora. As escolhas antigas (esquema, ataque rápido, câmera presa, mudo) são lidas das chaves
de antes na primeira vez. O tamanho do HUD é o zoom da câmera do HUD: vale para o painel, o
minimapa, o placar do topo e os controles do toque; a loja, o placar do Tab e os outros painéis em
HTML ficam como estão.

### 4.6 Loja com Recomendados (P)

- A primeira aba, "Recomendados", traz a lista do herói (`HERO_BUILD`) em ordem, com o que já foi
  comprado marcado e o próximo item destacado.
- Ao abrir, o detalhe já mostra o próximo item (hoje mostra "Escolha um item...").

### 4.7 Chat rápido (M)

- Frases prontas (`QUICK_CHAT` em `shared`): "Boa!", "Obrigado", "Desculpa", "Vamos no Ciclope",
  "Runa!", "Cuidado com o arbusto", "Vou voltar para a base", "Preciso de ajuda", "GG".
- **Como mandar:** no PC, Enter abre a lista numerada (1–9) e o número envia; no toque, a opção
  "Frases" entra no leque de sinais.
- **Quem recebe:** só o time, com o mesmo limite de frequência dos sinais; aparece no feed com um som
  discreto. Na tela de fim, as frases vão para todos.
- **Servidor:** mensagem `quickChat { id }` validada e entregue ao time, como o `ping`.

## Etapa 5 — Som e visual

### 5.1 Música (P)

- 2 faixas do Ninja Adventure (CC0; registrar em `CREDITOS.md`): uma para o menu e o lobby, outra
  para a partida.
- **Formato:** convertidas para um tamanho pequeno (~64–96 kbps), em `.ogg` e `.m4a`, porque o Safari
  não toca `.ogg`.
- **Comportamento:**
  - carregadas depois que o menu aparece, para não atrasar a entrada;
  - tocam em loop, com transição suave ao trocar de tela;
  - volume próprio (4.5);
  - param na tela de fim, onde tocam a vitória ou a derrota.

**Feito (2026-11-23).** Faixas `1 - Adventure Begin` (menu e lobby) e `35 - Adventure` (partida),
normalizadas e em `.ogg` (~70 kbps) e `.m4a` (80 kbps): ~1,6 MB as duas no formato do navegador.
Tocam num `<audio>` (baixa enquanto toca, sem decodificar a faixa inteira) ligado ao contexto de som
do Phaser por um `GainNode`, porque no iPhone o volume do `<audio>` não muda nada. O menu começa a
baixar as duas quando aparece; antes do primeiro clique o navegador não deixa tocar, então a música
entra no primeiro gesto. Troca de faixa com transição de 1,5 s. O volume da música entrou nas
Configurações e o mudo (M) vale para ela também.

### 5.2 Morte, renascer e subir de nível (P)

- **Morte:** hoje o herói some na hora. Passa a piscar e apagar em ~0,6 s, com fumaça (`FX.smoke`) no lugar.
- **Renascer:** um brilho no ponto de nascimento.
- **Subir de nível:** um anel dourado subindo pelo boneco, que todos veem.

**Feito (2026-11-23).** Como planejado, em `entities/lifeFx.ts`: na morte, uma cópia do boneco pisca
e apaga (a view some na hora, como antes); quem morre escondido num arbusto não aparece. O nível
sobe com dois anéis dourados. Os três só aparecem para quem vê o herói.

### 5.3 Nexus explodindo no fim (P)

- Quando o nexus cai (`towerDown`), a câmera desliza até ele, com explosões em sequência e tremor.
- A tela de fim aparece ~2,5 s depois. É só no cliente: o servidor já encerrou a partida.
- **Torres:** explosão menor e tremor leve quando estão na tela.

**Feito (2026-11-23).** Em `entities/structureFx.ts`. A queda é vista pela mudança no estado (a torre
estava de pé e caiu), então quem entra numa partida já acabada não vê a cena. Na rendição não há
explosão e a tela de fim vem na hora. O som de torre caindo do nexus passou para a explosão final.

### 5.4 Tela de carregamento (P)

- Logo, barra de progresso no meio e uma dica sorteada (as mesmas do 6.4 e do Como jogar).
- Hoje é "Carregando... 37%" no canto, e no 4G os ~2,7 MB demoram.

**Feito (2026-11-23).** Em HTML (como o menu), para a fonte pixelada aparecer sem esperar o canvas.
Ainda não há logo desenhado: vai o nome do jogo no estilo do menu (7.5 decide o nome). As dicas
ficam em `ui/tips.ts`, com as só de PC ou só de toque marcadas, para o 6.1 e o 6.4 usarem.

## Etapa 6 — Telas

### 6.1 Menu inicial novo, Como jogar e Créditos (M)

- **Fundo:** o mapa desenhado (`drawTerrain`) passando devagar, com alguns heróis andando.
- **Conteúdo:** logo, nome do jogador no topo (lembra o último) e os botões:
  - Jogar com amigos (criar sala ou entrar com código);
  - Contra bots (3.2);
  - Como jogar;
  - Configurações (4.5);
  - Créditos.
- Selo "beta" com a versão (7.1).
- **Como jogar:** objetivo; o mapa (lanes, torres na ordem, Ciclope, runa, acampamentos, base e loja);
  os controles do esquema escolhido; dicas.
- **Créditos:** Ninja Adventure (CC0), Pixelify Sans (OFL) e quem fez o jogo.

**Feito (2026-11-23).** O fundo é o mapa de 1 lane com as torres e um herói sorteado com 3 minions de
cada time marchando pela lane, cada time de um lado dela, enquanto a câmera vai e volta de uma base à
outra (`gfx/menuBackdrop.ts`). "Jogar com amigos" troca os botões por criar sala e entrar com código.
O selo mostra "beta" e o `version` do `package.json` do cliente (0.1.0); o 7.1 junta o hash do commit.
O Como jogar tem abas (Objetivo, Mapa, Controles, Dicas) com os números tirados do `balance.ts`. Ainda
sem logo desenhado (7.5).

### 6.2 Tela de fim com estatísticas (M)

- No fim, o servidor manda o evento `matchEnd` com a duração, o motivo (2.3), as estatísticas (1.2) e
  as assistências (3.1).
- **Tela:**
  - título (Vitória ou Derrota, mais o motivo) e duração;
  - destaques: mais abates, mais dano em heróis, mais cura e escudo, mais ouro e mais minions (só o
    melhor de cada);
  - tabela por jogador: K/D/A, dano, dano recebido, cura e escudo, minions, ouro e itens.
- Botões "Jogar de novo" (6.3) e "Voltar ao menu".
- O painel de baixo e a compra rápida somem. Hoje, em janela pequena, o botão cobre o painel.
- A pesquisa (6.6) fica num canto.

**Feito (2026-11-23).** O `matchEnd` sai do mesmo registro da partida que é gravado (`matchSummary` em
`shared/src/matchSummary.ts`), então a tela e o `pnpm stats` contam igual. A room guarda o resumo e
manda de novo para quem pede (`matchEnd:get`, quem volta depois do fim). "Cura e escudo" conta só o
dado aos aliados, para o destaque ser do suporte (a cura em si mesmo fica no registro). Só a tabela rola:
o botão fica sempre à vista, também no 4v4 e no celular. "Jogar de novo" entra com o 6.3.

### 6.3 Jogar de novo na mesma sala (M)

- O dono aperta "Jogar de novo"; os outros veem "esperando o dono" e podem sair.
- **O servidor volta a sala para o lobby com o mesmo código:**
  - tira os bots;
  - zera os heróis (nível, XP, ouro, itens, poções, K/D/A, sequência e todos os horários de efeito);
  - limpa minions, torres, projéteis, monstros, runas e cascas;
  - cria um `World` novo e destranca a sala.
- Times, heróis, formato, modo e dificuldade continuam; todos voltam a "não pronto".
- **Cliente:** `MatchScene` e `HudScene` vão para o `Lobby` quando a fase volta a `lobby`.
- **Testes:** nada da partida anterior sobra (venenos, sentenças, elos, `damageTaken`, `stats`); o
  registro (1.1) da anterior já foi gravado; quem saiu não volta como fantasma.

**Feito (2026-11-23).** Testes em `server/src/systems/playAgain.test.ts`. Quem caiu e ainda pode
reconectar continua na sala (desconectado); enquanto isso o "Pronto" de todos não começa a partida.

### 6.4 Dicas da primeira partida (M)

- `client/src/hud/Tips.ts` mostra dicas curtas no lugar dos avisos.
  - Cada dica sai uma vez por navegador (`localStorage`).
  - Dá para desligar nas Configurações (4.5).
- **Gatilhos:**
  - começo: como andar e atacar no esquema em uso;
  - primeiro minion inimigo perto: o último golpe dá ouro;
  - primeira vez perto da torre inimiga: a torre bate em quem ataca herói perto dela, então deixe os
    minions apanharem;
  - ouro para um item na base: a compra rápida;
  - primeira morte: dá para comprar morto;
  - HP baixo longe da base: tecla B;
  - W e R liberadas;
  - Ciclope e runa aparecendo;
  - torre interna caindo: super minion;
  - nexus vulnerável.
- **Pronto quando:** um amigo que nunca jogou entende o objetivo sem ninguém explicar.

### 6.5 Lobby: chat, tirar da sala e botões (P)

- Chat de texto no lobby: até 120 caracteres, com limite de frequência, só para quem está na sala.
- O dono pode tirar alguém da sala (`lobby:kick`), útil se o beta for aberto.
- "Sair" fica com cor neutra; hoje chama tanto a atenção quanto "Pronto".
- O modo, a dificuldade e o Aleatório já entram no 3.2 e no 3.3.

**Feito (2026-11-23).** Chat na coluna do time azul (5 mensagens a cada 10 s; as 30 últimas para quem
entra). Tirar da sala pede um segundo clique e fecha a conexão como saída consentida: com outro código
o Colyseus trata como queda e segura o herói esperando reconexão. Quem foi tirado pode voltar pelo
código; barrar de verdade precisaria de contas (ou do IP, se o beta aberto pedir).

### 6.6 Pesquisa no fim da partida (P)

- Na tela de fim: "Como foi a partida?", de 1 a 5 estrelas, com comentário opcional.
- Vai por `POST /feedback` (o mesmo caminho dos relatos) e é gravada em `feedback.jsonl` com o id da
  partida do registro (1.1), para cruzar com o resultado.

## Etapa 7 — Preparação para o lançamento

### 7.1 Versão do cliente × servidor (P)

- A versão (`package.json` mais o hash do commit) entra no cliente pelo Vite e no servidor, e vai no
  `JoinOptions`.
- Se for diferente, o servidor recusa com "Saiu uma versão nova: recarregue a página", e o menu mostra
  um botão de recarregar.
- A versão também aparece no menu (6.1) e vai nos relatos e no registro.

### 7.2 Limite de mensagens e nomes (P)

- Cada cliente tem um balde de fichas: ~40 mensagens/s, com rajada de 60.
  - Acima disso, a mensagem é descartada e registrada no log.
  - Se continuar, o cliente é desconectado.
- Nomes: tirar caracteres de controle. Se o beta for aberto, um filtro simples de palavrões.

### 7.3 Picos de CPU dos bots (M)

- Cronometrar cada sistema do `simulate` no `pnpm sim` para achar a origem dos picos de até 55 ms.
- Espalhar o "pensamento" dos bots entre ticks (cada bot no seu tick) e limitar as rotas com custo
  extra por tick.
- **Meta no PC de desenvolvimento:** p99 do 4v4 abaixo de 5 ms e nenhum tick acima de 25 ms. Na VPS
  (mais lenta e com várias salas no mesmo processo), um pico vira engasgo para todos.

### 7.4 Textos de produção (P)

- Erros de conexão para quem joga, como "Não foi possível conectar ao servidor. Tente de novo em
  instantes.", sem textos de desenvolvimento como "Ele está rodando?".
- Revisar os textos e acentos das telas.

### 7.5 Nome definitivo do jogo (P; a decisão é sua)

- "League of 2D" é provisório e lembra muito o League of Legends. Escolher o nome antes de divulgar.
- Trocar o título, o manifesto, os ícones, os textos e o `CLAUDE.md`.

### 7.6 Celulares e aviso de privacidade (P)

- Testar no iPhone (no Safari, tela cheia só com o app instalado; o áudio só libera no primeiro toque)
  e num Android mais fraco.
- O painel de relato avisa que vão junto o print e dados técnicos (navegador, tela), e o Como jogar
  tem uma linha sobre isso.

### 7.7 Salas públicas (M; só se o beta for aberto a desconhecidos)

- Opção pública ou privada no lobby.
- Lista de salas públicas no menu ("Procurar partida"), pelo `LobbyRoom` do Colyseus.
- "Partida rápida": entra na primeira sala com vaga.

## Etapa 8 — Deploy na VPS (por último)

### 8.1 Node serve o cliente; cliente no mesmo domínio (P)

- O express do Colyseus serve `client/dist`:
  - `index.html` sem cache;
  - os arquivos com hash, com cache longo.
- Fora do `pnpm dev`, o cliente conecta em `location.origin` (`wss://` no HTTPS) em vez da porta 2567
  (`serverUrl` em `connection.ts`). Os relatos e a pesquisa seguem o mesmo endereço.

### 8.2 Docker e Caddy (M)

- `docker/Dockerfile.server` em etapas: instala com pnpm, roda `pnpm build` e deixa na imagem final só
  o necessário.
- `docker-compose.yml` com o jogo e o Caddy:
  - HTTPS automático, WebSocket e compressão;
  - volumes para `reports/`, `matches/` e o feedback;
  - reinício automático.
- Desligamento suave: avisar as salas antes de reiniciar.

### 8.3 Operação: status, logs e cópia dos registros (P)

- `/status` (salas, jogadores, versão e há quanto tempo está no ar) e o monitor do Colyseus com senha.
- Log do servidor com data e hora.
- Script de deploy (`git pull`, build e restart).
- Comando para trazer os registros para o seu PC e rodar o `pnpm stats`.

### 8.4 Beta fechado, depois aberto

- Primeiro fechado: amigos, com link direto.
- **Checklist antes de abrir:**
  - a etapa 7 completa;
  - um fim de semana de partidas sem erro grave;
  - relatos e registros conferidos;
  - ritmo do 2v2 perto do alvo no `pnpm stats`.

---

## Dependências

- 1.1 → 1.2 → 1.3 → 1.4: a régua fica pronta antes de mexer no fim de jogo (2.1).
- 2.2 vem antes de 2.3: "Sair da partida", no menu Esc, deixa o herói com o bot.
- 3.1 (assistências) vem antes de 4.3 (placar) e de 6.2 (tela de fim).
- 1.2 (estatísticas) vem antes de 6.2.
- 4.2 (textos dos heróis num lugar só) vem antes de 6.1 (Como jogar).
- 4.5 (configurações) vem antes de 5.1 (volume da música) e de 6.1.
- 7.1 (versão) vem antes da etapa 8.
- 3.5 (passivas) pode ser feita aos poucos, uma dupla entre as outras etapas.

## Depois do beta

- **Névoa de guerra e sentinela** (G): plano em `docs/plano-nevoa-e-sentinela.md`. O elixir (3.4) já
  adianta os consumíveis genéricos.
- **Predição do próprio herói** (G): decidir com o ping medido no beta (4.3). Antes, tentar baixar o
  atraso de desenho do próprio herói (`LOCAL_DELAY_MS = 70`).
- **`StateView`**, para esconder de verdade quem está no arbusto: só se aparecer trapaça.
- **Heróis novos** (Colosso, Encantador e o banco de ideias): 14 já é bastante para aprender no beta.
- **Contas, ranking e matchmaking:** fora do escopo do MVP.
