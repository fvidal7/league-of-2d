// Escolha de alvo dos controles de toque: botão de ataque, botão de minion e habilidade tocada
// sem mirar. Sem Phaser, para testar no Node. Isto só escolhe o pedido; o servidor valida tudo.

export type CandidateKind = "hero" | "minion" | "monster" | "tower";

/** Inimigo que pode ser escolhido agora (vivo, visível e, se for torre, sem proteção). */
export interface Candidate {
  id: string;
  kind: CandidateKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** Raio do corpo: o alcance de ataque conta até a borda de torres e monstros (0 nos outros). */
  radius: number;
}

export interface Vec {
  x: number;
  y: number;
}

/** Folga além do alcance: quem está quase no alcance (ou andando) ainda conta. */
export const RANGE_SLACK = 30;

/** Distância de `from` até onde o ataque alcança o candidato. */
function reach(from: Vec, c: Candidate): number {
  return Math.hypot(c.x - from.x, c.y - from.y) - c.radius;
}

function nearest(from: Vec, list: Candidate[]): Candidate | undefined {
  let best: Candidate | undefined;
  let bestD = Infinity;
  for (const c of list) {
    const d = reach(from, c);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function lowestHp(list: Candidate[], ratio: boolean): Candidate | undefined {
  let best: Candidate | undefined;
  let bestHp = Infinity;
  for (const c of list) {
    const hp = ratio ? c.hp / Math.max(1, c.maxHp) : c.hp;
    if (hp < bestHp) {
      bestHp = hp;
      best = c;
    }
  }
  return best;
}

/**
 * Botão grande de ataque:
 * 1. herói inimigo no alcance (o com menos HP proporcional);
 * 2. a unidade mais perto no alcance (minion, estrutura ou monstro neutro);
 * 3. o herói mais perto até `acquire` (o herói vai até ele);
 * 4. o minion ou a estrutura mais perto até `acquire`. Monstro neutro só no alcance, para não
 *    puxar um acampamento ou o Ciclope sem querer.
 */
export function pickAttackTarget(from: Vec, candidates: Candidate[], range: number, acquire: number): Candidate | undefined {
  const inRange = candidates.filter((c) => reach(from, c) <= range + RANGE_SLACK);
  const heroes = inRange.filter((c) => c.kind === "hero");
  if (heroes.length > 0) return lowestHp(heroes, true);
  if (inRange.length > 0) return nearest(from, inRange);
  const near = candidates.filter((c) => c.kind !== "monster" && reach(from, c) <= acquire);
  return nearest(from, near.filter((c) => c.kind === "hero")) ?? nearest(from, near);
}

/** Até quantos px do ponto mirado um alvo ainda é "o mirado" (conta até a borda de torres e monstros). */
export const AIM_SNAP = 90;

/** Raio da mira arrastada do botão de ataque: o alcance do herói, mas nunca menos que `acquire`. */
export function attackAimRadius(range: number, acquire: number): number {
  return Math.max(range, acquire);
}

/**
 * Mira arrastada do botão de ataque (foco): o inimigo mais perto do ponto mirado, até `snap` px dele.
 * Vale qualquer um, até monstro neutro: quem mira escolheu.
 */
export function pickAimedTarget(point: Vec, candidates: Candidate[], snap = AIM_SNAP): Candidate | undefined {
  return nearest(point, candidates.filter((c) => reach(point, c) <= snap));
}

/**
 * Botão de minion (último golpe): o minion ou monstro neutro no alcance com menos HP; sem nenhum,
 * o minion mais perto até `acquire`. Nunca herói nem estrutura.
 */
export function pickLastHitTarget(from: Vec, candidates: Candidate[], range: number, acquire: number): Candidate | undefined {
  const units = candidates.filter((c) => c.kind === "minion" || c.kind === "monster");
  const inRange = units.filter((c) => reach(from, c) <= range + RANGE_SLACK);
  if (inRange.length > 0) return lowestHp(inRange, false);
  return nearest(from, units.filter((c) => c.kind === "minion" && reach(from, c) <= acquire));
}

/**
 * Habilidade tocada sem mirar: o herói inimigo mais perto no alcance; senão o minion ou monstro
 * mais perto no alcance. Estruturas não levam dano de habilidade.
 */
export function pickSkillTarget(from: Vec, candidates: Candidate[], range: number): Candidate | undefined {
  const inRange = candidates.filter((c) => c.kind !== "tower" && reach(from, c) <= range + RANGE_SLACK);
  return nearest(from, inRange.filter((c) => c.kind === "hero")) ?? nearest(from, inRange);
}

/**
 * Ponto da mira arrastada. `drag` é o arraste do polegar já dividido pelo arraste máximo
 * (tamanho de 0 a 1). Habilidade em ponto cai a essa fração do alcance; em direção, vai sempre
 * até o alcance (o servidor só usa a direção).
 */
export function aimPoint(hero: Vec, drag: Vec, range: number, kind: "point" | "direction"): Vec {
  const len = Math.hypot(drag.x, drag.y);
  if (len < 1e-6) return { x: hero.x, y: hero.y };
  const scale = kind === "direction" ? range / len : range * Math.min(1, len) / len;
  return { x: Math.round(hero.x + drag.x * scale), y: Math.round(hero.y + drag.y * scale) };
}

/** Normaliza um vetor; (0, 0) continua (0, 0). */
export function unit(v: Vec): Vec {
  const len = Math.hypot(v.x, v.y);
  return len < 1e-6 ? { x: 0, y: 0 } : { x: v.x / len, y: v.y / len };
}

/** Quantos passos de ângulo o joystick usa: menos mensagens, e 32 direções já são suaves. */
export const JOYSTICK_STEPS = 32;

/**
 * Direção do joystick: arraste menor que `deadZone` (fração do raio) é parado; o resto vira um
 * vetor unitário arredondado para um dos `JOYSTICK_STEPS` ângulos (só manda quando muda de passo).
 */
export function joystickDirection(drag: Vec, radius: number, deadZone = 0.25): Vec {
  const len = Math.hypot(drag.x, drag.y);
  if (len < radius * deadZone) return { x: 0, y: 0 };
  const step = (Math.PI * 2) / JOYSTICK_STEPS;
  const angle = Math.round(Math.atan2(drag.y, drag.x) / step) * step;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { x: round(Math.cos(angle)) || 0, y: round(Math.sin(angle)) || 0 };
}
