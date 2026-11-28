// Um tick da partida: todos os sistemas, sempre nesta ordem. Usado pela room e pelos testes.

import type { World } from "../world";
import { updateArena } from "./arena";
import { updateAttackMove } from "./attackMove";
import { updateCarcereiro } from "./carcereiro";
import { updateFlights } from "./coruja";
import { updateGems } from "./gems";
import { updateCastBuffer } from "./castBuffer";
import { updateDecoys } from "./decoys";
import { updateDisplacements } from "./displacement";
import { updateFear } from "./fear";
import { updateBubbles } from "./guardia";
import { updateBots } from "./heroBot";
import { updateLeavers } from "./leaver";
import { updateSurrender } from "./surrender";
import { isAttackLocked, updateHeroCombat } from "./combat";
import { updateRegen, updateRespawn } from "./heroLifecycle";
import { updateMinions } from "./minionAI";
import { updateWaves } from "./minionLifecycle";
import { moveSpeedScale, updateItemPassives } from "./itemPassives";
import { updateMovement, updateSteering } from "./movement";
import { updatePoison } from "./poison";
import { updateProjectiles } from "./projectiles";
import { updateSeparation } from "./separation";
import { updateDashes, updateDelayed, updateZones } from "./skills";
import { updateMonsters } from "./monsters";
import { updateRecall } from "./recall";
import { updateRunes } from "./runes";
import { updateTowers } from "./towerAI";
import { updateVision } from "./vision";

export function simulate(world: World, dtMs: number): void {
  if (world.state.phase !== "playing") return;
  const dt = dtMs / 1000;
  world.state.time += dtMs;
  updateRespawn(world);
  // Quem está escondido é decidido antes de todo mundo escolher alvo.
  updateVision(world);
  updateWaves(world);
  // Quem caiu ou ficou parado vira bot antes de os bots pensarem.
  updateLeavers(world, dtMs);
  updateSurrender(world);
  if (world.state.phase !== "playing") return;
  updateBots(world);
  updateAttackMove(world);
  // Depois de quem dá ordens (bots, ataque-movimento) e antes de andar e atacar.
  updateRecall(world);
  // Habilidade pedida um pouco antes de poder sair: lança assim que der (antes do auto-ataque).
  updateCastBuffer(world);
  updateHeroCombat(world);
  updateMinions(world);
  updateTowers(world);
  updateMonsters(world, dt);
  updateRunes(world);
  updateMovement(
    world.state,
    world.paths,
    dt,
    (id) => isAttackLocked(world, id),
    (id) => moveSpeedScale(world, id),
  );
  updateSteering(world, dt);
  updateFear(world, dt);
  // Voo da Coruja acabou: pousa no chão livre (depois de andar, antes da separação).
  updateFlights(world);
  updateDashes(world, dt);
  // Elo de ferro que esticou puxa (antes de andar os deslocamentos).
  updateCarcereiro(world);
  updateDisplacements(world, dt);
  updateSeparation(world);
  updateProjectiles(world, dt);
  updateDelayed(world);
  updateZones(world);
  // Depois de todo o dano do tick: a bolha cujo escudo quebrou estoura.
  updateBubbles(world);
  updatePoison(world);
  updateItemPassives(world);
  updateDecoys(world);
  updateRegen(world);
  // Mina, coleta e contagem das gemas: depois de todo o movimento e das mortes do tick.
  updateGems(world);
  // Por último: os abates deste tick já contam para o fim da arena.
  updateArena(world);
}
