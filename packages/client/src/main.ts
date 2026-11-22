import Phaser from "phaser";
import { installErrorLog } from "./debug/errorLog";
import { releaseStuckTouches } from "./input/stuckTouches";
import { BootScene } from "./scenes/BootScene";
import { HudScene } from "./scenes/HudScene";
import { LobbyScene } from "./scenes/LobbyScene";
import { MatchScene } from "./scenes/MatchScene";
import { MenuScene } from "./scenes/MenuScene";

// Antes de tudo: os erros do console vão junto nos relatos de problema.
installErrorLog();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#0d140d",
  pixelArt: true,
  // Pinça precisa de dois dedos ao mesmo tempo (um a mais de folga).
  input: { activePointers: 3 },
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  scene: [BootScene, MenuScene, LobbyScene, MatchScene, HudScene],
});

releaseStuckTouches(game);

// Em dev, deixa o jogo acessível no console do navegador para depuração.
if (import.meta.env.DEV) {
  (window as unknown as { game: Phaser.Game }).game = game;
}
