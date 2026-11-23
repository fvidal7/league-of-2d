import { describe, expect, it } from "vitest";
import { BOT, BOT_DIFFICULTY, GOLD, MAPS, MINION, RECALL, RUNE, SKILLS, netWorth, NEXUS, TOWER, distance, getSpawnPoint, laneMap, nextBuildItem, type HeroType } from "@moba/shared";
import { Minion, type Monster } from "@moba/shared/schema";
import { newWorld, run, tick } from "../testing/world";
import type { World } from "../world";
import { gameBushes } from "../grid";
import { campHome, campOf } from "./camps";
import { addBot, assignBotLanes } from "./heroBot";
import { createHero } from "./heroLifecycle";
import { levelUp } from "./rewards";
import { LANE } from "../testing/world";

const LANE_Y = LANE.blue.y;
const MID_X = 1600;

function addMinion(world: World, id: string, team: "blue" | "red", x: number, y = LANE_Y): Minion {
  const m = new Minion();
  m.id = id;
  m.team = team;
  m.kind = "melee";
  m.x = x;
  m.y = y;
  m.hp = m.maxHp = MINION.melee.hp;
  world.state.minions.set(id, m);
  world.minions.set(id, { nextAttackAt: 0, repathAt: 0, laneOffset: 0, mode: "lane" });
  return m;
}

/** Bot vermelho no meio da lane, longe das torres. */
function setup(heroType: HeroType = "arqueiro", towers = false) {
  const world = newWorld({ towers });
  const bot = addBot(world, "bot", "Bot", "red", heroType);
  bot.x = MID_X;
  bot.y = LANE_Y;
  return { world, bot };
}

describe("bot", () => {
  it("machucado e sem inimigo por perto, volta para a base pelo retorno", () => {
    const { world, bot } = setup();
    bot.hp = bot.maxHp * (BOT.fleeHp - 0.05);
    tick(world);
    expect(bot.recallUntil).toBeGreaterThan(0);
    run(world, RECALL.channelSeconds * 1000 + 200);
    expect({ x: bot.x, y: bot.y }).toEqual(getSpawnPoint(laneMap, "red"));
  });

  it("machucado com herói inimigo perto, recua a pé (sem retorno) e bebe poção", () => {
    const { world, bot } = setup();
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 300, LANE_Y));
    bot.hp = bot.maxHp * (BOT.fleeHp - 0.05);
    bot.potions = 1;
    tick(world);
    expect(bot.recallUntil).toBe(0);
    expect(bot.potions).toBe(0);
    expect(world.paths.has(bot.id)).toBe(true);
  });

  it("farma: ataca o minion inimigo por perto, de preferência o que morre no próximo golpe", () => {
    const { world, bot } = setup();
    addMinion(world, "m1", "blue", MID_X - 150);
    const weak = addMinion(world, "m2", "blue", MID_X - 250);
    weak.hp = 10;
    tick(world);
    expect(bot.targetId).toBe("m2");
  });

  it("luta com o herói inimigo por perto e usa a Q nele", () => {
    const { world, bot } = setup("maga");
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 200, LANE_Y));
    tick(world);
    expect(bot.targetId).toBe("p");
    expect(bot.qReadyAt).toBeGreaterThan(0); // soltou a bola de fogo
    expect(bot.mana).toBeLessThan(bot.maxMana);
  });

  it("suporte com o parceiro de lane por perto não tira o último golpe e fica atrás dele", () => {
    const { world, bot } = setup("monge");
    world.bots.get("bot")!.role = "support";
    const weak = addMinion(world, "m1", "blue", MID_X - 200);
    weak.hp = 10;
    const partner = createHero("a", "A", "red", "arqueiro", MID_X - 60, LANE_Y);
    world.state.players.set(partner.id, partner);
    tick(world);
    expect(bot.targetId).not.toBe("m1");
    // Sozinho, farma.
    world.state.players.delete(partner.id);
    tick(world, 300);
    expect(bot.targetId).toBe("m1");
  });

  it("Monge cura o aliado machucado com a Palma", () => {
    const { world, bot } = setup("monge");
    const ally = createHero("a", "A", "red", "arqueiro", MID_X + 150, LANE_Y);
    ally.hp = Math.round(ally.maxHp * (BOT.healAllyBelowHp - 0.15));
    world.state.players.set(ally.id, ally);
    const before = ally.hp;
    tick(world);
    expect(bot.qReadyAt).toBeGreaterThan(0);
    expect(ally.hp).toBeGreaterThan(before);
  });

  it("Monge machucado usa a Palma curativa nele mesmo", () => {
    const { world, bot } = setup("monge");
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 200, LANE_Y));
    bot.hp = Math.round(bot.maxHp * (BOT.healBelowHp - 0.05));
    const hp = bot.hp;
    tick(world);
    expect(bot.qReadyAt).toBeGreaterThan(0);
    expect(bot.hp).toBeGreaterThan(hp);
  });

  it("Ninja usa a Marca da morte no herói inimigo machucado", () => {
    const { world, bot } = setup("ninja");
    const enemy = createHero("p", "P", "blue", "maga", MID_X - 250, LANE_Y);
    enemy.hp = Math.round(enemy.maxHp * (BOT.markBelowHp - 0.1));
    world.state.players.set("p", enemy);
    bot.level = 5;
    tick(world);
    expect(bot.rReadyAt).toBeGreaterThan(0);
    // O golpe sai depois do aviso da marca.
    run(world, SKILLS.marcaWindupSeconds * 1000 + 100);
    expect(distance(bot, enemy)).toBeLessThan(60);
  });

  it("machucado, foge do herói inimigo em vez de brigar", () => {
    const { world, bot } = setup();
    const enemy = createHero("p", "P", "blue", "arqueiro", MID_X - 200, LANE_Y);
    world.state.players.set("p", enemy);
    bot.hp = bot.maxHp * (BOT.cautiousHp - 0.05);
    run(world, 1500);
    expect(bot.targetId).toBe("");
    expect(distance(bot, enemy)).toBeGreaterThan(200 + 40);
  });

  it("com vida muito baixa vai para a base e não briga", () => {
    const { world, bot } = setup();
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", MID_X - 200, LANE_Y));
    bot.hp = bot.maxHp * (BOT.fleeHp - 0.05);
    const base = getSpawnPoint(laneMap, "red");
    const before = distance(bot, base);
    run(world, 1000);
    expect(bot.targetId).toBe("");
    expect(distance(bot, base)).toBeLessThan(before - 50);
  });

  it("recua quando vários minions inimigos estão batendo nele", () => {
    const { world, bot } = setup("cavaleiro");
    const a = addMinion(world, "a", "blue", MID_X - 30);
    const b = addMinion(world, "b", "blue", MID_X - 30, LANE_Y + 30);
    a.targetId = b.targetId = "bot";
    const startX = bot.x;
    tick(world);
    tick(world);
    run(world, 1000);
    expect(bot.x).toBeGreaterThan(startX + 60); // vermelho recua para a direita
  });

  it("não entra sozinho no alcance da torre inimiga", () => {
    const { world, bot } = setup("arqueiro", true);
    const outer = world.state.towers.get("outer_blue")!;
    // Um minion inimigo bem na frente da torre, como isca.
    addMinion(world, "isca", "blue", outer.x + 60, outer.y);
    bot.x = outer.x + TOWER.range + 120;
    bot.y = outer.y;
    run(world, 4000);
    expect(distance(bot, outer)).toBeGreaterThan(TOWER.range);
    expect(bot.hp).toBe(bot.maxHp);
  });

  it("também não entra sozinho no alcance do nexus inimigo", () => {
    const { world, bot } = setup("arqueiro", true);
    // As duas torres azuis já caíram: só sobra o nexus.
    for (const id of ["outer_blue", "inner_blue"]) world.state.towers.get(id)!.dead = true;
    // Um inimigo vivo longe: sem vantagem, o bot não tenta fechar a partida (ver endGame.test.ts).
    world.state.players.set("p", createHero("p", "P", "blue", "cavaleiro", 2900, LANE_Y));
    const nexus = world.state.towers.get("nexus_blue")!;
    addMinion(world, "isca", "blue", nexus.x + 60, nexus.y);
    bot.x = nexus.x + NEXUS.range + 120;
    bot.y = nexus.y;
    run(world, 4000);
    expect(distance(bot, nexus)).toBeGreaterThan(NEXUS.range);
    expect(bot.hp).toBe(bot.maxHp);
  });

  it("sem nada por perto, acompanha a própria onda logo atrás do minion da frente", () => {
    const { world, bot } = setup();
    // Minion aliado (vermelho anda para a esquerda) parado mais à frente.
    const front = addMinion(world, "aliado", "red", MID_X - 400);
    world.minions.get("aliado")!.nextAttackAt = Infinity;
    world.minions.delete("aliado"); // fica parado: sem IA
    run(world, 4000);
    expect(Math.abs(bot.x - (front.x + BOT.followBehind))).toBeLessThan(40);
  });

  describe("usa o mapa", () => {
    /** Bot vermelho com a runa e o Ciclope no mapa (o Ciclope já de pé). */
    function mapSetup(botX = MID_X) {
      const world = newWorld({ runes: true, monsters: true });
      world.nextRegenAt = Infinity;
      const bot = addBot(world, "bot", "Bot", "red", "cavaleiro");
      bot.x = botX;
      bot.y = LANE_Y;
      const monster = world.state.monsters.get("ciclope")!;
      monster.dead = false;
      monster.hp = monster.maxHp;
      monster.respawnAt = Infinity;
      const rune = world.state.runes.get("runa")!;
      rune.respawnAt = Infinity; // só aparece quando o teste mandar
      return { world, bot, monster, rune };
    }

    it("vai buscar a runa por perto e captura", () => {
      const { world, bot, rune } = mapSetup();
      rune.kind = "cura";
      tick(world);
      expect(distance(world.bots.get("bot")!.moveTo!, rune)).toBeLessThan(5);
      run(world, 6000 + RUNE.captureSeconds * 1000);
      expect(rune.kind).toBe("");
    });

    it("deixa a runa para um aliado que já está capturando sozinho", () => {
      const { world, rune } = mapSetup();
      rune.kind = "cura";
      world.state.players.set("p", createHero("p", "P", "red", "maga", rune.x, rune.y));
      run(world, BOT_DIFFICULTY.normal.thinkMs * 2 + 100);
      const target = world.bots.get("bot")!.moveTo;
      expect(!target || distance(target, rune) > 100).toBe(true);
    });

    it("não disputa a runa com um herói inimigo que está mais perto dela", () => {
      const { world, rune } = mapSetup(1000);
      rune.kind = "velocidade";
      world.state.players.set("p", createHero("p", "P", "blue", "maga", rune.x + 40, rune.y));
      tick(world);
      const target = world.bots.get("bot")!.moveTo;
      expect(!target || distance(target, rune) > 100).toBe(true);
    });

    it("ajuda o aliado que já está batendo no Ciclope, mesmo em nível baixo", () => {
      const { world, bot, monster } = mapSetup();
      const ally = createHero("a", "A", "red", "arqueiro", monster.x + 100, monster.y);
      ally.targetId = monster.id;
      monster.hp = monster.maxHp / 2; // o aliado já bateu bastante
      world.state.players.set(ally.id, ally);
      tick(world);
      expect(bot.targetId).toBe(monster.id);
    });

    it("só começa o Ciclope junto com um aliado forte e sem inimigo à vista perto do covil", () => {
      const { world, bot, monster } = mapSetup();
      for (let i = 1; i < BOT.epicMinLevel; i++) levelUp(bot);
      bot.hp = bot.maxHp;
      bot.potions = BOT.potionsCarried;
      tick(world);
      expect(bot.targetId).not.toBe(monster.id); // sozinho, não

      const ally = createHero("a", "A", "red", "monge", bot.x + 100, bot.y);
      for (let i = 1; i < BOT.epicMinLevel; i++) levelUp(ally);
      ally.hp = ally.maxHp;
      ally.potions = BOT.potionsCarried;
      world.state.players.set(ally.id, ally);
      const enemy = createHero("p", "P", "blue", "maga", monster.x - 400, monster.y + 100);
      world.state.players.set(enemy.id, enemy);
      tick(world);
      run(world, 300);
      expect(bot.targetId).not.toBe(monster.id); // inimigo perto do covil

      world.state.players.delete(enemy.id);
      run(world, 300);
      expect(bot.targetId).toBe(monster.id);
    });

    it("dois bots no nível 5 começam e terminam o Ciclope, mesmo perdendo vida no caminho", () => {
      const { world, bot, monster } = mapSetup();
      world.nextRegenAt = 0; // com a regeneração normal
      const partner = addBot(world, "bot2", "Bot 2", "red", "arqueiro");
      for (const h of [bot, partner]) {
        for (let i = 1; i < BOT.epicMinLevel; i++) levelUp(h);
        h.hp = h.maxHp;
        h.potions = BOT.potionsCarried;
        h.x = monster.x + 250;
        h.y = monster.y + (h === bot ? -40 : 40);
      }
      let lowest = 1;
      const tanks = new Set<string>();
      for (let t = 0; t < 60_000 && !monster.dead; t += 250) {
        run(world, 250);
        lowest = Math.min(lowest, bot.hp / bot.maxHp, partner.hp / partner.maxHp);
        if (monster.targetId) tanks.add(monster.targetId);
      }
      expect(monster.dead).toBe(true);
      expect(lowest).toBeLessThan(BOT.epicMinHp); // largavam aqui antes
      expect(bot.dead || partner.dead).toBe(false);
      expect(tanks.size).toBe(2); // revezaram o Ciclope
    });

    it("larga o Ciclope quando a conta diz que não dá para terminar", () => {
      const { world, bot, monster } = mapSetup();
      bot.targetId = monster.id;
      bot.hp = bot.maxHp * 0.2; // sozinho e machucado, com o Ciclope de vida cheia
      tick(world);
      expect(bot.targetId).not.toBe(monster.id);
    });

    /** Põe de pé só esse acampamento e o bot ao lado dele, dentro da clareira. */
    function campSetup(campId: string) {
      const { world, bot } = mapSetup();
      const camp: Monster[] = [];
      world.state.monsters.forEach((m) => {
        if (campOf(m) !== campId) return;
        m.dead = false;
        m.hp = m.maxHp;
        m.respawnAt = 0;
        camp.push(m);
      });
      const home = campHome(camp[0]!);
      bot.x = home.x;
      bot.y = home.y + 64;
      return { world, bot, camp, home, ids: camp.map((m) => m.id) };
    }

    it("sem minion para farmar, limpa o acampamento de cima sozinho e termina o que começou", () => {
      const { world, bot, camp, ids } = campSetup("cima_vermelho");
      tick(world);
      expect(ids).toContain(bot.targetId);
      run(world, 30000);
      expect(camp.every((m) => m.dead)).toBe(true);
      expect(bot.dead).toBe(false);
      // O ouro dos monstros pode já ter virado poção (machucado, ele volta à base pelo retorno e compra).
      expect(netWorth(bot)).toBeGreaterThan(0);
    });

    it("o acampamento de baixo: com vida cheia encara sozinho; machucado, só com um aliado", () => {
      const { world, bot, ids } = campSetup("baixo_vermelho");
      bot.hp = bot.maxHp * 0.65;
      run(world, 1000);
      expect(ids).not.toContain(bot.targetId);

      const ally = createHero("a", "A", "red", "arqueiro", bot.x + 60, bot.y);
      world.state.players.set(ally.id, ally);
      run(world, 500);
      expect(ids).toContain(bot.targetId);

      const solo = campSetup("baixo_vermelho");
      run(solo.world, 500);
      expect(solo.ids).toContain(solo.bot.targetId);
    });

    it("não começa acampamento com herói inimigo à vista perto dele", () => {
      const { world, bot, home, ids } = campSetup("cima_vermelho");
      world.state.players.set("p", createHero("p", "P", "blue", "maga", home.x - 450, home.y));
      run(world, 1000);
      expect(ids).not.toContain(bot.targetId);
    });

    it("com um aliado humano na selva, deixa para ele os acampamentos do nosso lado", () => {
      const { world, ids } = campSetup("cima_vermelho");
      const spawn = getSpawnPoint(laneMap, "red");
      const jungler = createHero("j", "J", "red", "ninja", spawn.x, spawn.y);
      jungler.lanePick = "jungle";
      world.state.players.set(jungler.id, jungler);
      run(world, 1000);
      expect(ids).not.toContain(world.state.players.get("bot")!.targetId);
    });

    it("esperando a onda, fica escondido no arbusto ao lado do ponto de espera", () => {
      const { world, bot } = mapSetup();
      // Minion aliado parado: o ponto de espera fica logo atrás dele, colado num arbusto da lane.
      addMinion(world, "aliado", "red", 1350);
      world.minions.delete("aliado");
      run(world, 4000);
      expect(gameBushes.regionAt(bot.x, bot.y)).toBeGreaterThanOrEqual(0);
      expect(bot.hidden).toBe(true);
    });

    /** Menor distância entre o caminho (de `from` passando pelos pontos) e `p`. */
    function closestApproach(from: { x: number; y: number }, path: { x: number; y: number }[], p: { x: number; y: number }) {
      let best = Infinity;
      let prev = from;
      for (const q of path) {
        for (let t = 0; t <= 1; t += 0.02) best = Math.min(best, distance({ x: prev.x + (q.x - prev.x) * t, y: prev.y + (q.y - prev.y) * t }, p));
        prev = q;
      }
      return best;
    }

    it("fugindo, a rota até a base dá a volta no herói inimigo que está no caminho", () => {
      const { world, bot } = mapSetup(1300);
      bot.hp = Math.round(bot.maxHp * (BOT.fleeHp - 0.05));
      // Do outro lado da ponte, bem no caminho do bot até a base vermelha.
      const enemy = createHero("p", "P", "blue", "cavaleiro", 1800, LANE_Y);
      world.state.players.set("p", enemy);
      tick(world);
      const path = world.paths.get("bot")!;
      expect(path.length).toBeGreaterThan(1);
      expect(closestApproach(bot, path, enemy)).toBeGreaterThan(150);
    });

    it("fugindo de um perseguidor, se esconde num arbusto e ele perde o alvo", () => {
      const { world, bot } = mapSetup(1400);
      bot.hp = Math.round(bot.maxHp * (BOT.fleeHp - 0.05));
      const enemy = createHero("p", "P", "blue", "cavaleiro", 1150, LANE_Y);
      enemy.targetId = "bot";
      world.state.players.set("p", enemy);
      run(world, 2000);
      expect(gameBushes.regionAt(bot.x, bot.y)).toBeGreaterThanOrEqual(0);
      expect(bot.hidden).toBe(true);
      expect(enemy.targetId).toBe("");
      expect(bot.dead).toBe(false);
    });

    it("lembra do inimigo que sumiu num arbusto: não vai na runa enquanto conta com ele mais perto", () => {
      const { world, rune } = mapSetup();
      // Minion aliado parado: o bot espera perto da ponte, a uns 450 px a pé da runa.
      addMinion(world, "aliado", "red", 1710);
      world.minions.delete("aliado");
      rune.kind = "escudo";
      // Na passarela azul da runa: à vista e bem mais perto dela que o bot.
      const enemy = createHero("p", "P", "blue", "maga", 1500, rune.y);
      world.state.players.set("p", enemy);
      const rt = world.bots.get("bot")!;
      const goingToRune = () => !!rt.moveTo && distance(rt.moveTo, rune) < 5;
      tick(world);
      expect(goingToRune()).toBe(false); // à vista e mais perto da runa

      enemy.x = 1424; // entra no arbusto da entrada da passarela
      run(world, 1000);
      expect(enemy.hidden).toBe(true);
      expect(goingToRune()).toBe(false); // sumiu, mas o bot lembra dele ali

      run(world, BOT.memoryMs);
      expect(goingToRune()).toBe(true); // esqueceu: vai buscar
    });
  });

  describe("mapa de 2 lanes", () => {
    const laneY = (id: string) => MAPS.lane2.lanes.find((l) => l.id === id)!.points[1]!.y;

    it("os bots de cada time se dividem entre as lanes", () => {
      const world = newWorld({ map: "lane2" });
      for (let i = 0; i < 4; i++) addBot(world, `b${i}`, `B${i}`, i < 2 ? "blue" : "red", "arqueiro");
      assignBotLanes(world);
      for (const team of ["blue", "red"]) {
        const lanes = [...world.bots.entries()]
          .filter(([id]) => world.state.players.get(id)!.team === team)
          .map(([, rt]) => rt.lane)
          .sort();
        expect(lanes, team).toEqual(["bot", "top"]);
      }
    });

    it("o humano conta na lane em que está, e os bots completam a outra", () => {
      const world = newWorld({ map: "lane2" });
      world.state.players.set("p", createHero("p", "P", "blue", "maga", 1200, laneY("top")));
      addBot(world, "b1", "B1", "blue", "arqueiro");
      addBot(world, "b2", "B2", "blue", "monge");
      assignBotLanes(world);
      expect([world.bots.get("b1")!.lane, world.bots.get("b2")!.lane].sort()).toEqual(["bot", "top"]);
      // Chegou outro humano em cima (3 contra 1): o bot de cima desce e fica 2 em cada lane.
      world.state.players.set("q", createHero("q", "Q", "blue", "ninja", 1300, laneY("top")));
      assignBotLanes(world);
      expect([world.bots.get("b1")!.lane, world.bots.get("b2")!.lane]).toEqual(["bot", "bot"]);
    });

    it("na base, o humano conta pela lane que escolheu no lobby; quem vai para a selva não conta", () => {
      const world = newWorld({ map: "lane2" });
      const spawn = MAPS.lane2.spawns.blue;
      const p = createHero("p", "P", "blue", "maga", spawn.x, spawn.y);
      p.lanePick = "bot";
      world.state.players.set(p.id, p);
      addBot(world, "b1", "B1", "blue", "arqueiro");
      assignBotLanes(world);
      expect(world.bots.get("b1")!.lane).toBe("top");

      const world2 = newWorld({ map: "lane2" });
      const j = createHero("j", "J", "blue", "ninja", spawn.x, spawn.y);
      j.lanePick = "jungle";
      world2.state.players.set(j.id, j);
      addBot(world2, "b1", "B1", "blue", "arqueiro");
      addBot(world2, "b2", "B2", "blue", "monge");
      assignBotLanes(world2);
      expect([world2.bots.get("b1")!.lane, world2.bots.get("b2")!.lane].sort()).toEqual(["bot", "top"]);
    });

    it("4v4 com papéis: top sozinho, dupla no bot e a selva fora da conta das lanes", () => {
      const world = newWorld({ map: "lane2" });
      world.state.teamSize = 4;
      addBot(world, "b1", "B1", "blue", "cavaleiro", "top");
      addBot(world, "b2", "B2", "blue", "arqueiro", "carry");
      addBot(world, "b3", "B3", "blue", "monge", "support");
      addBot(world, "b4", "B4", "blue", "ninja", "jungle");
      assignBotLanes(world);
      const lane = (id: string) => world.bots.get(id)!.lane;
      expect([lane("b1"), lane("b2"), lane("b3")]).toEqual(["top", "bot", "bot"]);
      expect(world.bots.get("b4")!.role).toBe("jungle");
    });

    it("humano que foi para o top no lugar do suporte: o top bot desce para o bot", () => {
      const world = newWorld({ map: "lane2" });
      world.state.teamSize = 4;
      world.state.players.set("p", createHero("p", "P", "blue", "princesa", 1200, laneY("top")));
      addBot(world, "b1", "B1", "blue", "samurai", "top");
      addBot(world, "b2", "B2", "blue", "arqueiro", "carry");
      addBot(world, "b4", "B4", "blue", "ninja", "jungle");
      assignBotLanes(world);
      expect(world.bots.get("b1")!.lane).toBe("bot");
      expect(world.bots.get("b1")!.role).toBe("carry");
      expect(world.bots.get("b2")!.lane).toBe("bot");
      expect(world.bots.get("b4")!.role).toBe("jungle");
    });

    it("o bot da selva vai para o acampamento do lado dele antes de nascer e limpa quando nasce", () => {
      const world = newWorld({ map: "lane2", monsters: true });
      world.state.teamSize = 4;
      const bot = addBot(world, "bot", "Bot", "blue", "samurai", "jungle");
      world.botLanesAt = Infinity;
      tick(world);
      const rt = world.bots.get("bot")!;
      const homes = [...world.state.monsters.values()].filter((m) => campOf(m)).map((m) => campHome(m));
      expect(rt.moveTo && homes.some((h) => distance(h, rt.moveTo!) < 5)).toBe(true);
      expect(rt.moveTo!.x).toBeLessThan(MAPS.lane2.widthPx / 2);

      run(world, 45_000);
      const camps = [...world.state.monsters.values()].filter((m) => campOf(m));
      expect(camps.some((m) => m.dead && m.respawnAt > 0)).toBe(true); // limpou pelo menos um
      expect(bot.dead).toBe(false);
    });

    it("o bot da selva faz gank no inimigo que briga com um aliado por perto", () => {
      const world = newWorld({ map: "lane2" });
      const bot = addBot(world, "bot", "Bot", "blue", "ninja", "jungle");
      world.botLanesAt = Infinity;
      bot.x = 1000;
      bot.y = laneY("bot") - 400;
      const ally = createHero("a", "A", "blue", "arqueiro", 1100, laneY("bot"));
      world.state.players.set(ally.id, ally);
      const enemy = createHero("p", "P", "red", "maga", 1250, laneY("bot"));
      world.state.players.set(enemy.id, enemy);
      tick(world);
      const rt = world.bots.get("bot")!;
      expect(bot.targetId === enemy.id || (rt.moveTo && distance(rt.moveTo, enemy) < 30)).toBe(true);
    });

    it("o bot acompanha a onda da lane dele", () => {
      const world = newWorld({ map: "lane2" });
      const bot = addBot(world, "bot", "Bot", "red", "arqueiro");
      world.bots.get("bot")!.lane = "bot";
      world.botLanesAt = Infinity; // não redivide
      const front = addMinion(world, "aliado", "red", 2000, laneY("bot"));
      front.lane = "bot";
      world.minions.delete("aliado"); // fica parado: sem IA
      bot.x = 2900;
      bot.y = 800;
      run(world, 12_000);
      expect(Math.abs(bot.y - laneY("bot"))).toBeLessThan(60);
      expect(Math.abs(bot.x - (front.x + BOT.followBehind))).toBeLessThan(60);
    });
  });
});

describe("compras dos bots", () => {
  const build = ["grimorio", "botasSabio", "pergaminho", "cajado"] as const;

  it("compra primeiro os itens de origem, na ordem da lista", () => {
    expect(nextBuildItem(build, [])).toBe("tomo");
    expect(nextBuildItem(build, ["tomo"])).toBe("botas");
    expect(nextBuildItem(build, ["tomo", "botas"])).toBe("varinha");
    expect(nextBuildItem(build, ["tomo", "botas", "varinha"])).toBe("cristal");
  });

  it("com os itens de origem, faz as melhorias na ordem da lista", () => {
    expect(nextBuildItem(build, ["tomo", "botas", "varinha", "cristal"])).toBe("grimorio");
    expect(nextBuildItem(build, ["grimorio", "botas", "varinha", "cristal"])).toBe("botasSabio");
    expect(nextBuildItem(build, ["grimorio", "botasSabio", "pergaminho", "cajado"])).toBeUndefined();
  });

  it("um item final já comprado sem o de origem conta como feito", () => {
    expect(nextBuildItem(build, ["grimorio"])).toBe("botas");
  });

  it("no começo da partida, com o ouro inicial, compra um item inicial e uma poção", () => {
    const world = newWorld();
    const spawn = getSpawnPoint(laneMap, "blue");
    const bot = addBot(world, "b", "Bot", "blue", "maga");
    bot.x = spawn.x;
    bot.y = spawn.y;
    bot.gold = GOLD.start;
    run(world, 2000);
    expect([...bot.items]).toEqual(["tomo"]);
    expect(bot.potions).toBe(1);
  });
});
