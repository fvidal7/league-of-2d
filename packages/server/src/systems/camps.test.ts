import { describe, expect, it } from "vitest";
import { CAMP, CAMP_MONSTERS, NEUTRAL_TEAM, WAVE, campFirstSpawnSeconds, campPower, campReward, distance, type CampMonsterKind } from "@moba/shared";
import type { Monster } from "@moba/shared/schema";
import { gameGrid } from "../grid";
import { newWorld, run, tick } from "../testing/world";
import { campHome, campOf } from "./camps";
import { applyDamage } from "./damage";
import { createHero } from "./heroLifecycle";
import { spawnWave } from "./minionLifecycle";
import { castSkill } from "./skills";

/** Quando o último tipo de monstro de acampamento aparece pela primeira vez (ms). */
const lastCampSpawnMs = campFirstSpawnSeconds("lane1") * 1000;

/** Partida com os acampamentos já de pé. */
function setup(campId = "baixo_azul") {
  const world = newWorld({ monsters: true });
  world.nextRegenAt = Infinity; // sem regeneração nem ouro passivo atrapalhando as contas
  const { state } = world;
  state.time = lastCampSpawnMs;
  tick(world); // nascem
  const camp: Monster[] = [];
  state.monsters.forEach((m) => {
    if (campOf(m) === campId) camp.push(m);
  });
  const home = camp.map((m) => campHome(m));
  const center = { x: home.reduce((s, p) => s + p.x, 0) / home.length, y: home.reduce((s, p) => s + p.y, 0) / home.length };
  return { world, state, camp, center };
}

const stats = (m: Monster) => CAMP_MONSTERS[m.kind as CampMonsterKind];

describe("acampamentos da jungle", () => {
  it("2 acampamentos por time; os monstros são neutros e todos nascem juntos", () => {
    const world = newWorld({ monsters: true });
    const camps = new Set<string>();
    world.state.monsters.forEach((m) => {
      if (campOf(m)) camps.add(campOf(m));
    });
    expect([...camps].sort()).toEqual(["baixo_azul", "baixo_vermelho", "cima_azul", "cima_vermelho"]);
    const urso = [...world.state.monsters.values()].find((m) => m.kind === "urso")!;
    const cogumelo = [...world.state.monsters.values()].find((m) => m.kind === "cogumelo")!;
    expect(urso.team).toBe(NEUTRAL_TEAM);
    expect(urso.dead).toBe(true);
    expect(cogumelo.dead).toBe(true);
    world.state.time = campFirstSpawnSeconds("lane1") * 1000 - 150;
    tick(world);
    expect(cogumelo.dead).toBe(true);
    world.state.time = campFirstSpawnSeconds("lane1") * 1000 - 50;
    tick(world);
    expect(cogumelo.dead).toBe(false);
    expect(urso.dead).toBe(false);
    expect(urso.hp).toBe(CAMP_MONSTERS.urso.hp);
    // Não bloqueiam o caminho como o Ciclope: andam.
    expect(gameGrid.isBlockedAt(urso.x, urso.y)).toBe(false);
  });

  it("não atacam quem só passa perto", () => {
    const { world, state, center } = setup();
    const h = createHero("h", "H", "blue", "cavaleiro", center.x + 40, center.y);
    state.players.set(h.id, h);
    run(world, 3000);
    expect(h.hp).toBe(h.maxHp);
  });

  it("bater em um puxa o acampamento inteiro, que persegue e ataca", () => {
    const { world, state, camp, center } = setup();
    const h = createHero("h", "H", "blue", "arqueiro", center.x - 160, center.y);
    state.players.set(h.id, h);
    const urso = camp.find((m) => m.kind === "urso")!;
    applyDamage(world, urso, 10, h.id, { type: "verdadeiro" });
    run(world, 2500);
    for (const m of camp) expect(m.targetId, m.id).toBe("h");
    expect(h.hp).toBeLessThan(h.maxHp);
    // Andaram até ele.
    for (const m of camp) expect(distance(m, h), m.id).toBeLessThanOrEqual(stats(m).range + 40);
  });

  it("tomam a casca da Troca de pele pelo Envenenador e vão nela", () => {
    const { world, state, camp, center } = setup();
    const h = createHero("h", "H", "blue", "envenenador", center.x - 120, center.y);
    h.level = 5;
    state.players.set(h.id, h);
    const urso = camp.find((m) => m.kind === "urso")!;
    applyDamage(world, urso, 10, h.id, { type: "verdadeiro" });
    run(world, 500);
    expect(castSkill(world, h, "W", center)).toBe(true);
    const decoy = [...state.decoys.values()][0]!;
    tick(world);
    for (const m of camp) expect(m.targetId, m.id).toBe(decoy.id);
    // O primeiro golpe estoura a casca.
    run(world, 1500);
    expect(state.decoys.size).toBe(0);
  });

  it("largam quem foge para longe de casa e voltam recuperando o HP aos poucos", () => {
    const { world, state, camp, center } = setup();
    const h = createHero("h", "H", "blue", "arqueiro", center.x - 120, center.y);
    state.players.set(h.id, h);
    const urso = camp.find((m) => m.kind === "urso")!;
    applyDamage(world, urso, 200, h.id, { type: "verdadeiro" });
    run(world, 1000);
    // Foge para bem longe do acampamento.
    h.x = center.x - CAMP.leashRadius - 200;
    run(world, 200);
    const recovering = urso.hp;
    expect(recovering).toBeLessThan(urso.maxHp); // não volta cheio de uma vez
    run(world, 200);
    expect(urso.hp).toBeGreaterThan(recovering);
    run(world, 6000);
    for (const m of camp) {
      expect(m.targetId).toBe("");
      expect(m.hp).toBe(m.maxHp);
      expect(distance(m, campHome(m)), m.id).toBeLessThanOrEqual(8);
    }
  });

  it("último golpe: ouro para quem matou, XP para o time por perto; volta só depois de limpo", () => {
    const { world, state, camp, center } = setup();
    const a = createHero("a", "A", "blue", "cavaleiro", center.x - 60, center.y);
    const b = createHero("b", "B", "blue", "maga", center.x - 120, center.y);
    const far = createHero("far", "Longe", "blue", "monge", 200, 200);
    for (const h of [a, b, far]) state.players.set(h.id, h);
    const [first, ...rest] = camp;
    const goldBefore = a.gold;
    applyDamage(world, first!, first!.hp, a.id, { type: "verdadeiro" });
    expect(first!.dead).toBe(true);
    expect(a.gold).toBe(goldBefore + stats(first!).gold);
    expect(b.gold).toBe(0);
    const xpShare = Math.round(stats(first!).xp / 2);
    expect(a.xp).toBe(xpShare);
    expect(b.xp).toBe(xpShare);
    expect(far.xp).toBe(0);
    // O resto do acampamento ainda está de pé: o morto não tem hora para voltar.
    expect(first!.respawnAt).toBe(0);
    run(world, (CAMP.respawnSeconds + 5) * 1000);
    expect(first!.dead).toBe(true);

    for (const m of rest) applyDamage(world, m, m.hp, a.id, { type: "verdadeiro" });
    const at = state.time + CAMP.respawnSeconds * 1000;
    for (const m of camp) expect(m.respawnAt).toBe(at);
    state.time = at - 50;
    tick(world);
    for (const m of camp) {
      expect(m.dead).toBe(false);
      expect(m.hp).toBe(m.maxHp);
      expect(distance(m, campHome(m))).toBeLessThanOrEqual(1);
    }
  });

  it("nascem uns 3 s depois de as primeiras ondas se encontrarem na lane, nos dois mapas", () => {
    for (const map of ["lane1", "lane2"] as const) {
      const world = newWorld({ map, towers: true });
      world.state.time = WAVE.firstWaveSeconds * 1000;
      spawnWave(world, "blue");
      spawnWave(world, "red");
      world.nextWaveAt = Infinity;
      let meet = 0;
      while (!meet && world.state.time < 60_000) {
        run(world, 100);
        for (const m of world.state.minions.values()) if (world.state.minions.has(m.targetId)) meet = world.state.time;
      }
      const delay = campFirstSpawnSeconds(map) * 1000 - meet;
      expect(delay, map).toBeGreaterThan(1500);
      expect(delay, map).toBeLessThan(4500);
    }
  });

  it("cada vez que volta, o acampamento vem um nível acima: mais HP, dano, ouro e XP, até o máximo", () => {
    const { world, state, camp, center } = setup("cima_azul");
    const a = createHero("a", "A", "blue", "cavaleiro", center.x, center.y + 40);
    state.players.set(a.id, a);
    const cogumelo = camp[0]!;
    expect(cogumelo.level).toBe(1);
    const clear = () => {
      for (const m of camp) applyDamage(world, m, m.hp, a.id, { type: "verdadeiro" });
      state.time = cogumelo.respawnAt;
      tick(world);
    };
    clear();
    expect(cogumelo.level).toBe(2);
    expect(cogumelo.maxHp).toBe(Math.round(CAMP_MONSTERS.cogumelo.hp * (1 + CAMP.growthPower)));
    expect(cogumelo.hp).toBe(cogumelo.maxHp);
    // Mais ouro para quem mata.
    const gold = a.gold;
    applyDamage(world, cogumelo, cogumelo.hp, a.id, { type: "verdadeiro" });
    expect(a.gold - gold).toBe(Math.round(CAMP_MONSTERS.cogumelo.gold * campReward(2)));
    // Mais dano em quem ele briga.
    const other = camp[1]!;
    a.x = other.x + 20;
    a.y = other.y;
    applyDamage(world, other, 1, a.id, { type: "verdadeiro" });
    const hp = a.hp;
    run(world, 100);
    expect(hp - a.hp).toBeCloseTo(CAMP_MONSTERS.cogumelo.damage * campPower(2), 0);
    a.hp = a.maxHp;
    applyDamage(world, other, other.hp, a.id, { type: "verdadeiro" });
    state.time = cogumelo.respawnAt;
    tick(world);
    for (let i = 0; i < CAMP.maxLevel + 3; i++) clear();
    expect(cogumelo.level).toBe(CAMP.maxLevel);
    expect(cogumelo.maxHp).toBe(Math.round(CAMP_MONSTERS.cogumelo.hp * campPower(CAMP.maxLevel)));
  });

  it("o Slime (mapa de 2 lanes) se divide em 2 pequenos que já brigam; o acampamento volta depois dos 3", () => {
    const world = newWorld({ map: "lane2", monsters: true });
    world.nextRegenAt = Infinity;
    const { state } = world;
    state.time = campFirstSpawnSeconds("lane2") * 1000;
    tick(world);
    const camp = [...state.monsters.values()].filter((m) => campOf(m) === "slime_azul");
    const slime = camp.find((m) => m.kind === "slime")!;
    const minis = camp.filter((m) => m.kind === "slimeMini");
    expect(minis).toHaveLength(CAMP_MONSTERS.slime.splitInto!.count);
    expect(slime.dead).toBe(false);
    for (const m of minis) expect(m.dead).toBe(true); // só aparecem quando ele morre

    const h = createHero("h", "H", "blue", "cavaleiro", slime.x, slime.y + 40);
    state.players.set(h.id, h);
    applyDamage(world, slime, slime.hp, h.id, { type: "verdadeiro" });
    expect(slime.dead).toBe(true);
    expect(slime.respawnAt).toBe(0); // os pequenos ainda estão de pé
    for (const m of minis) {
      expect(m.dead).toBe(false);
      expect(m.hp).toBe(CAMP_MONSTERS.slimeMini.hp);
      expect(distance(m, slime)).toBeLessThan(30);
    }
    const hp = h.hp;
    run(world, 2000);
    expect(h.hp).toBeLessThan(hp); // vieram brigar com quem matou o grande

    const gold = h.gold;
    for (const m of minis) applyDamage(world, m, m.hp, h.id, { type: "verdadeiro" });
    expect(h.gold - gold).toBe(CAMP_MONSTERS.slimeMini.gold * minis.length);
    const at = state.time + CAMP.respawnSeconds * 1000;
    expect(slime.respawnAt).toBe(at);
    for (const m of minis) expect(m.respawnAt).toBe(0);
    state.time = at;
    tick(world);
    expect(slime.dead).toBe(false);
    expect(slime.level).toBe(2);
    for (const m of minis) expect(m.dead).toBe(true);
    // No nível 2, os pequenos que saem dele também são do nível 2.
    applyDamage(world, slime, slime.hp, h.id, { type: "verdadeiro" });
    for (const m of minis) expect(m.maxHp).toBe(Math.round(CAMP_MONSTERS.slimeMini.hp * campPower(2)));
  });

  it("matar um monstro do acampamento não conta abate nem dá ponto a ninguém", () => {
    const { world, state, camp, center } = setup("cima_vermelho");
    const h = createHero("h", "H", "blue", "cavaleiro", center.x, center.y + 40);
    state.players.set(h.id, h);
    for (const m of camp) applyDamage(world, m, m.hp, h.id, { type: "verdadeiro" });
    expect(state.killsBlue).toBe(0);
    expect(h.kills).toBe(0);
    expect(world.events.some((e) => e.type === "kill")).toBe(false);
  });
});
