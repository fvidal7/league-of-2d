import Phaser from "phaser";
import { BootScene } from "./scenes/BootScene";
import { HudScene } from "./scenes/HudScene";
import { MatchScene } from "./scenes/MatchScene";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#0d140d",
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  scene: [BootScene, MatchScene, HudScene],
});

// Em dev, deixa o jogo acessível no console do navegador para depuração.
if (import.meta.env.DEV) {
  (window as unknown as { game: Phaser.Game }).game = game;
}
