import { describe, expect, it } from "vitest";
import {
  aimPoint,
  attackAimRadius,
  joystickDirection,
  leadTarget,
  LEAD_MAX_MS,
  skillAimDrag,
  updateHeading,
  pickAimedTarget,
  pickAttackTarget,
  pickLastHitTarget,
  pickLockedTarget,
  lockKeepRadius,
  pickSkillTarget,
  type Candidate,
} from "./autoTarget";

const ME = { x: 0, y: 0 };

function unit(id: string, kind: Candidate["kind"], x: number, hp = 100, maxHp = 100, radius = 0): Candidate {
  return { id, kind, x, y: 0, hp, maxHp, radius };
}

describe("botão de ataque", () => {
  it("herói no alcance vem antes de minion mais perto", () => {
    const list = [unit("m", "minion", 40), unit("h", "hero", 150)];
    expect(pickAttackTarget(ME, list, 160, 250)?.id).toBe("h");
  });

  it("entre heróis no alcance, o com menos HP proporcional", () => {
    const list = [unit("cheio", "hero", 50, 600, 600), unit("fraco", "hero", 150, 200, 500)];
    expect(pickAttackTarget(ME, list, 180, 250)?.id).toBe("fraco");
  });

  it("sem herói no alcance, a unidade mais perto no alcance (torre conta da borda)", () => {
    const list = [unit("m", "minion", 120), unit("t", "tower", 100, 2000, 2000, 22), unit("h", "hero", 240)];
    expect(pickAttackTarget(ME, list, 150, 250)?.id).toBe("t");
  });

  it("fora do alcance, vai atrás do herói antes do minion", () => {
    const list = [unit("m", "minion", 200), unit("h", "hero", 240)];
    expect(pickAttackTarget(ME, list, 50, 250)?.id).toBe("h");
  });

  it("monstro neutro só no alcance; nada perto devolve undefined", () => {
    expect(pickAttackTarget(ME, [unit("urso", "monster", 200)], 50, 250)).toBeUndefined();
    expect(pickAttackTarget(ME, [unit("urso", "monster", 60)], 50, 250)?.id).toBe("urso");
    expect(pickAttackTarget(ME, [unit("m", "minion", 400)], 50, 250)).toBeUndefined();
  });
});

describe("botão de minion", () => {
  it("o minion com menos HP no alcance, nunca herói nem torre", () => {
    const list = [unit("cheio", "minion", 30, 300), unit("quase", "minion", 150, 20), unit("h", "hero", 10, 1), unit("t", "tower", 20)];
    expect(pickLastHitTarget(ME, list, 160, 250)?.id).toBe("quase");
  });

  it("sem minion no alcance, o mais perto até o raio de busca", () => {
    const list = [unit("longe", "minion", 240), unit("perto", "minion", 210)];
    expect(pickLastHitTarget(ME, list, 50, 250)?.id).toBe("perto");
    expect(pickLastHitTarget(ME, [unit("h", "hero", 30)], 50, 250)).toBeUndefined();
  });
});

describe("habilidade tocada", () => {
  it("herói mais perto no alcance; sem herói, minion; torre nunca", () => {
    expect(pickSkillTarget(ME, [unit("m", "minion", 100), unit("h", "hero", 400)], 500)?.id).toBe("h");
    expect(pickSkillTarget(ME, [unit("m", "minion", 100), unit("h", "hero", 700)], 500)?.id).toBe("m");
    expect(pickSkillTarget(ME, [unit("t", "tower", 100)], 500)).toBeUndefined();
  });
});

describe("mira arrastada", () => {
  it("em ponto, cai na fração do alcance; em direção, vai até o alcance", () => {
    expect(aimPoint(ME, { x: 0.5, y: 0 }, 600, "point")).toEqual({ x: 300, y: 0 });
    expect(aimPoint(ME, { x: 0.5, y: 0 }, 600, "direction")).toEqual({ x: 600, y: 0 });
    expect(aimPoint(ME, { x: 0, y: 2 }, 600, "point")).toEqual({ x: 0, y: 600 });
  });
});

describe("joystick", () => {
  it("zona morta é parado; fora dela, vetor unitário", () => {
    expect(joystickDirection({ x: 5, y: 0 }, 60)).toEqual({ x: 0, y: 0 });
    expect(joystickDirection({ x: 50, y: 0 }, 60)).toEqual({ x: 1, y: 0 });
    const d = joystickDirection({ x: 30, y: 30 }, 60);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 2);
  });

  it("pequenas mudanças de ângulo dão a mesma direção (não manda mensagem à toa)", () => {
    expect(joystickDirection({ x: 50, y: 1 }, 60)).toEqual(joystickDirection({ x: 50, y: -1 }, 60));
  });
});

describe("botão de ataque andando pelo joystick", () => {
  it("fora do alcance só vale alvo à frente", () => {
    const list = [unit("atras", "hero", -150), unit("frente", "minion", 200)];
    expect(pickAttackTarget(ME, list, 50, 250, { x: 1, y: 0 })?.id).toBe("frente");
    expect(pickAttackTarget(ME, list, 50, 250, { x: -1, y: 0 })?.id).toBe("atras");
  });

  it("fugindo: não pega nada lá de trás fora do alcance, mas bate no que está no alcance", () => {
    expect(pickAttackTarget(ME, [unit("h", "hero", 220)], 180, 250, { x: -1, y: 0 })).toBeUndefined();
    expect(pickAttackTarget(ME, [unit("h", "hero", 150)], 180, 250, { x: -1, y: 0 })?.id).toBe("h");
  });
});

describe("mira do botão de ataque (foco)", () => {
  it("escolhe o inimigo mais perto do ponto mirado, não do herói", () => {
    const list = [unit("perto", "minion", 40), unit("mirado", "hero", 200)];
    expect(pickAimedTarget({ x: 190, y: 0 }, list)?.id).toBe("mirado");
  });

  it("nada perto do ponto mirado: nenhum alvo", () => {
    expect(pickAimedTarget({ x: 400, y: 0 }, [unit("m", "minion", 40)])).toBeUndefined();
  });

  it("torre e monstro contam da borda", () => {
    const list = [unit("t", "tower", 300, 2000, 2000, 40)];
    expect(pickAimedTarget({ x: 180, y: 0 }, list, 90)?.id).toBe("t");
  });

  it("raio da mira: o alcance, mas nunca menos que o de pegar alvo", () => {
    expect(attackAimRadius(50, 250)).toBe(250);
    expect(attackAimRadius(300, 250)).toBe(300);
  });
});

describe("habilidade tocada", () => {
  it("prefere o herói que está levando o auto-ataque, mesmo mais longe", () => {
    const list = [unit("perto", "hero", 100), unit("alvo", "hero", 300)];
    expect(pickSkillTarget(ME, list, 400, "alvo")?.id).toBe("alvo");
    expect(pickSkillTarget(ME, list, 400)?.id).toBe("perto");
  });

  it("herói no alcance ganha do minion que está levando o auto-ataque", () => {
    const list = [unit("m", "minion", 60), unit("h", "hero", 300)];
    expect(pickSkillTarget(ME, list, 400, "m")?.id).toBe("h");
  });

  it("sem herói: o minion do auto-ataque, senão o mais perto; alvo fora do alcance não conta", () => {
    const list = [unit("perto", "minion", 60), unit("farm", "minion", 200)];
    expect(pickSkillTarget(ME, list, 400, "farm")?.id).toBe("farm");
    expect(pickSkillTarget(ME, [unit("h", "hero", 600), ...list], 400, "h")?.id).toBe("perto");
  });
});

describe("mira arrastada da habilidade", () => {
  it("a folga não conta: logo depois dela a mira está colada no herói", () => {
    expect(skillAimDrag(25, 0, 90, 24).x).toBeLessThan(0.05);
    expect(skillAimDrag(90, 0, 90, 24)).toEqual({ x: 1, y: 0 });
    expect(skillAimDrag(0, 300, 90, 24)).toEqual({ x: 0, y: 1 });
  });

  it("nunca perde a direção", () => {
    const d = skillAimDrag(-24, 0, 90, 24);
    expect(d.x).toBeLessThan(0);
    expect(d.y).toBe(0);
  });
});

describe("para onde o herói está virado", () => {
  it("empurrõezinhos não mudam; andar de verdade muda", () => {
    let st = { anchor: { x: 0, y: 0 }, heading: { x: 1, y: 0 } };
    st = updateHeading(st.anchor, { x: -3, y: 4 }, st.heading);
    expect(st.heading).toEqual({ x: 1, y: 0 });
    st = updateHeading(st.anchor, { x: 0, y: -20 }, st.heading);
    expect(st.heading).toEqual({ x: 0, y: -1 });
    expect(st.anchor).toEqual({ x: 0, y: -20 });
  });
});

describe("alvo travado", () => {
  it("continua no travado mesmo com herói mais fraco no alcance", () => {
    const list = [unit("travado", "hero", 100, 500, 500), unit("fraco", "hero", 50, 50, 500)];
    expect(pickLockedTarget(ME, list, "travado", 180, 250)?.id).toBe("travado");
  });

  it("vale para minion travado também", () => {
    const list = [unit("m", "minion", 120), unit("h", "hero", 100)];
    expect(pickLockedTarget(ME, list, "m", 180, 250)?.id).toBe("m");
  });

  it("solta quando o alvo some (morreu ou entrou no arbusto)", () => {
    expect(pickLockedTarget(ME, [unit("h", "hero", 100)], "outro", 180, 250)).toBeUndefined();
  });

  it("solta quando o alvo passa do raio de trava, que conta da borda", () => {
    const keep = lockKeepRadius(180, 250);
    expect(pickLockedTarget(ME, [unit("h", "hero", keep)], "h", 180, 250)?.id).toBe("h");
    expect(pickLockedTarget(ME, [unit("h", "hero", keep + 1)], "h", 180, 250)).toBeUndefined();
    expect(pickLockedTarget(ME, [unit("t", "tower", keep + 20, 2000, 2000, 22)], "t", 180, 250)?.id).toBe("t");
  });

  it("sem trava, nada", () => {
    expect(pickLockedTarget(ME, [unit("h", "hero", 100)], "", 180, 250)).toBeUndefined();
  });
});

describe("antecipar quem anda", () => {
  const from = { x: 0, y: 0 };

  it("alvo parado: mira nele", () => {
    expect(leadTarget(from, { x: 300, y: 0 }, { x: 0, y: 0 }, { speed: 1000, delayMs: 0 })).toEqual({ x: 300, y: 0 });
  });

  it("área que cai depois de um tempo: onde ele vai estar quando cair", () => {
    const at = leadTarget(from, { x: 300, y: 0 }, { x: 0, y: 140 }, { speed: 0, delayMs: 1000 });
    expect(at.x).toBeCloseTo(300);
    expect(at.y).toBeCloseTo(140);
  });

  it("projétil: o tempo de voo até o ponto bate com o tempo que o alvo leva para chegar lá", () => {
    const target = { x: 400, y: 0 };
    const v = { x: 0, y: 145 };
    const speed = 650;
    const at = leadTarget(from, target, v, { speed, delayMs: 0 }, 50);
    const flight = Math.hypot(at.x, at.y) / speed + 0.05;
    expect(at.y).toBeCloseTo(v.y * flight, 0);
    expect(at.y).toBeGreaterThan(80);
  });

  it("não antecipa mais que LEAD_MAX_MS", () => {
    const at = leadTarget(from, { x: 0, y: 0 }, { x: 100, y: 0 }, { speed: 0, delayMs: 5000 });
    expect(at.x).toBeCloseTo((100 * LEAD_MAX_MS) / 1000);
  });
});
