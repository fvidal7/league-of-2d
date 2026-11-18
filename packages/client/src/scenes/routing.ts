import type Phaser from "phaser";
import type { MatchRoom } from "../net/connection";

/** Vai para a tela certa da sala (lobby enquanto não começou, partida depois), assim que o estado chegar. */
export function enterRoom(scene: Phaser.Scene, room: MatchRoom): void {
  const go = () => scene.scene.start(room.state.phase === "lobby" ? "Lobby" : "Match", { room });
  // O primeiro estado pode já ter chegado junto com a entrada na sala.
  if (room.state?.phase) go();
  else room.onStateChange.once(go);
}
