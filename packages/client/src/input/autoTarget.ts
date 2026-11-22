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

/** Até quantos graus para o lado da direção do joystick um alvo ainda está "à frente". */
export const AHEAD_DEGREES = 60;

/** O candidato está à frente de quem anda em `heading` (vetor unitário)? */
function ahead(from: Vec, c: Candidate, heading: Vec): boolean {
  const dx = c.x - from.x;
  const dy = c.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return true;
  return (dx * heading.x + dy * heading.y) / len >= Math.cos((AHEAD_DEGREES * Math.PI) / 180);
}

/**
 * Botão grande de ataque:
 * 1. herói inimigo no alcance (o com menos HP proporcional);
 * 2. a unidade mais perto no alcance (minion, estrutura ou monstro neutro);
 * 3. o herói mais perto até `acquire` (o herói vai até ele);
 * 4. o minion ou a estrutura mais perto até `acquire`. Monstro neutro só no alcance, para não
 *    puxar um acampamento ou o Ciclope sem querer.
 * Com `heading` (andando pelo joystick, sem perseguir), 3 e 4 só valem à frente de para onde ele anda:
 * indo na direção do alvo, o golpe sai quando chegar; fugindo, não puxa nada lá de trás.
 */
export function pickAttackTarget(from: Vec, candidates: Candidate[], range: number, acquire: number, heading?: Vec): Candidate | undefined {
  const inRange = candidates.filter((c) => reach(from, c) <= range + RANGE_SLACK);
  const heroes = inRange.filter((c) => c.kind === "hero");
  if (heroes.length > 0) return lowestHp(heroes, true);
  if (inRange.length > 0) return nearest(from, inRange);
  const near = candidates.filter((c) => c.kind !== "monster" && reach(from, c) <= acquire && (!heading || ahead(from, c, heading)));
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
 * Folga do alvo travado além do maior entre o alcance e o `acquire`: passou disso, a trava solta
 * (o alvo fugiu para longe e o jogador já deve estar olhando para outra coisa).
 */
export const LOCK_BREAK_MARGIN = 200;

/** Até onde o alvo travado continua travado: o maior entre o alcance e `acquire`, mais a folga. */
export function lockKeepRadius(range: number, acquire: number): number {
  return Math.max(range, acquire) + LOCK_BREAK_MARGIN;
}

/**
 * Alvo travado (como no Wild Rift): quem o jogador escolheu mirando o ataque ou tocando nele.
 * Os toques seguintes no ataque (e o ataque segurado) vão nele, até mirar de novo, ele morrer ou
 * sumir (`candidates` só tem quem dá para escolher: escondido em arbusto não está) ou passar de
 * `lockKeepRadius`. Devolve undefined quando a trava solta.
 */
export function pickLockedTarget(
  from: Vec,
  candidates: Candidate[],
  lockId: string,
  range: number,
  acquire: number,
): Candidate | undefined {
  if (!lockId) return undefined;
  const c = candidates.find((u) => u.id === lockId);
  if (!c || reach(from, c) > lockKeepRadius(range, acquire)) return undefined;
  return c;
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
 * Habilidade tocada sem mirar (estruturas não levam dano de habilidade), tudo no alcance:
 * 1. o alvo do auto-ataque (`preferId`), se for herói;
 * 2. o herói inimigo mais perto;
 * 3. o alvo do auto-ataque, se for minion ou monstro (o que você está farmando);
 * 4. o minion ou monstro mais perto.
 */
export function pickSkillTarget(from: Vec, candidates: Candidate[], range: number, preferId?: string): Candidate | undefined {
  const inRange = candidates.filter((c) => c.kind !== "tower" && reach(from, c) <= range + RANGE_SLACK);
  const preferred = preferId ? inRange.find((c) => c.id === preferId) : undefined;
  if (preferred?.kind === "hero") return preferred;
  return nearest(from, inRange.filter((c) => c.kind === "hero")) ?? preferred ?? nearest(from, inRange);
}

/**
 * Arraste do polegar na mira de uma habilidade, já dividido pelo máximo (tamanho de 0 a 1). Os
 * primeiros `slop` px não contam (é a folga para o toque tremido não virar mira): assim a mira
 * começa colada no herói em vez de pular para um terço do alcance.
 */
export function skillAimDrag(dx: number, dy: number, max: number, slop: number): Vec {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 0, y: 0 };
  // Um mínimo, para a direção nunca se perder (habilidade em linha precisa dela).
  const mag = Math.max(0.01, Math.min(1, (len - slop) / Math.max(1, max - slop)));
  return { x: (dx / len) * mag, y: (dy / len) * mag };
}

/**
 * Direção para onde o herói está virado: só muda depois de ele andar `step` px desde a última
 * mudança, para empurrões entre unidades e o tremido da interpolação não a mudarem.
 */
export function updateHeading(anchor: Vec, pos: Vec, heading: Vec, step = 16): { anchor: Vec; heading: Vec } {
  const dx = pos.x - anchor.x;
  const dy = pos.y - anchor.y;
  const len = Math.hypot(dx, dy);
  if (len < step) return { anchor, heading };
  return { anchor: { x: pos.x, y: pos.y }, heading: { x: dx / len, y: dy / len } };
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

/** Antecipação máxima (ms): mais que isso o alvo já mudou de ideia, não adianta prever. */
export const LEAD_MAX_MS = 1200;

/**
 * Onde mirar para acertar quem anda: o ponto em que o alvo, seguindo reto em `velocity` (px/s),
 * estará quando o golpe chegar. O golpe sai de `from` a `timing.speed` px/s (0 = chega na hora) e
 * cai `timing.delayMs` depois; `extraMs` soma o atraso até o servidor receber o pedido. A conta é
 * refeita algumas vezes (o tempo de voo depende do ponto), e a antecipação não passa de `LEAD_MAX_MS`.
 */
export function leadTarget(
  from: Vec,
  target: Vec,
  velocity: Vec,
  timing: { speed: number; delayMs: number },
  extraMs = 0,
): Vec {
  if (Math.hypot(velocity.x, velocity.y) < 1) return { x: target.x, y: target.y };
  let t = 0;
  let at = { x: target.x, y: target.y };
  for (let i = 0; i < 6; i++) {
    const flightMs = timing.speed > 0 ? (Math.hypot(at.x - from.x, at.y - from.y) / timing.speed) * 1000 : 0;
    t = Math.min(LEAD_MAX_MS, extraMs + timing.delayMs + flightMs);
    at = { x: target.x + (velocity.x * t) / 1000, y: target.y + (velocity.y * t) / 1000 };
  }
  return at;
}
