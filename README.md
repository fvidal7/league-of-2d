# League of 2D

MOBA 2D top-down em pixel art, jogado no navegador do computador ou do celular, para partidas casuais entre amigos (1v1 até 4v4): lanes, torres, minions, monstros da selva, heróis com Q/W/R, loja de itens e lobby por código de sala.

**Stack:** TypeScript (monorepo pnpm) · Phaser 4 + Vite · Node 22 + Colyseus 0.18 · Vitest  
**Status:** em desenvolvimento, jogável em rede

## Destaques técnicos
- **Servidor autoritativo a 20 Hz:** o cliente só envia intenções (`move`, `attack`, `cast`…); o servidor valida alcance, recarga, mana e estado de cada comando.
- **Cliente interpolado** entre snapshots, sem predição; valores que mudam com o tempo trafegam como horário (`respawnAt`, `stunUntil`) para não gerar patch a cada tick.
- **Código compartilhado** (`packages/shared`): schemas, balanceamento, A* com suavização por linha de visão e gerador de mapa no formato do Tiled.
- **Bots** que assumem o herói de quem cai, com reconexão de até 3 min; votação de rendição, pings para o time e recap de morte.
- **74 arquivos de teste** cobrindo combate, habilidades, visão, loja, lanes, lobby e IA.
- Simulação de partidas sem cliente (`pnpm sim`) e relatório de estatísticas para balanceamento (`pnpm stats`).

## Estrutura
```
packages/
├─ shared/   # schemas Colyseus, balance.ts, protocolo, mapa, pathfinding
├─ server/   # MatchRoom (lobby → partida → fim) e sistemas de jogo
└─ client/   # Phaser: cenas, HUD, rede, câmera, gráficos
```

## Rodar
Requer Node 22 e pnpm.
```bash
pnpm install
pnpm dev          # servidor + cliente (http://localhost:5173)
pnpm test         # Vitest
pnpm typecheck
```

## Créditos
Arte base: [Ninja Adventure Asset Pack](https://pixel-boy.itch.io/ninja-adventure-asset-pack) (CC0). Heróis próprios gerados no PixelLab. Origem de cada arquivo em `CREDITOS.md` dentro de `packages/client/public/assets/`.
