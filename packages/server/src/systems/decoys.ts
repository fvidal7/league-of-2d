// Casca da Troca de pele (Envenenador W): fica parada onde ele estava e, para o time inimigo, é ele.
// Heróis podem atacá-la (o primeiro golpe estoura); os monstros dos acampamentos que brigavam com
// ele vão nela (camps.ts); torres, minions e o Ciclope não a enxergam.
// Ao estourar (golpe ou fim do tempo) solta uma nuvem de veneno.

import { SKILLS } from "@moba/shared";
import { Decoy, type Hero } from "@moba/shared/schema";
import { nextId, type World } from "../world";

export function createDecoy(world: World, owner: Hero, cloudDps: number): Decoy {
  const decoy = new Decoy();
  decoy.id = nextId(world, "d");
  decoy.ownerId = owner.id;
  decoy.team = owner.team;
  decoy.x = owner.x;
  decoy.y = owner.y;
  decoy.hp = owner.hp;
  decoy.maxHp = owner.maxHp;
  decoy.until = world.state.time + SKILLS.cascaSeconds * 1000;
  world.state.decoys.set(decoy.id, decoy);
  world.decoys.set(decoy.id, { cloudDps });
  return decoy;
}

/** Estoura a casca: some e deixa a nuvem de veneno no lugar. */
export function popDecoy(world: World, decoy: Decoy): void {
  const rt = world.decoys.get(decoy.id);
  removeDecoy(world, decoy.id);
  const now = world.state.time;
  world.zones.push({
    kind: "nuvem",
    sourceId: decoy.ownerId,
    team: decoy.team,
    x: decoy.x,
    y: decoy.y,
    radius: SKILLS.cascaCloudRadius,
    until: now + SKILLS.cascaCloudSeconds * 1000,
    nextPulseAt: now,
    pulseMs: SKILLS.poisonTickMs,
    healPerPulse: 0,
    damagePerPulse: 0,
    poisonDps: rt?.cloudDps ?? 0,
  });
  world.events.push({
    type: "skill",
    payload: { kind: "casca", heroId: decoy.ownerId, x: decoy.x, y: decoy.y, radius: SKILLS.cascaCloudRadius },
  });
}

function removeDecoy(world: World, id: string): void {
  world.state.decoys.delete(id);
  world.decoys.delete(id);
}

/** Casca no fim do tempo estoura; a de quem morreu só some. */
export function updateDecoys(world: World): void {
  const { state } = world;
  if (state.decoys.size === 0) return;
  for (const [id, decoy] of state.decoys) {
    const owner = state.players.get(decoy.ownerId);
    if (!owner || owner.dead) removeDecoy(world, id);
    else if (state.time >= decoy.until) popDecoy(world, decoy);
  }
}
