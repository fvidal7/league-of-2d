import type Phaser from "phaser";
import { FX } from "../gfx/assets";

/** Tamanho de um quadro da explosão no pacote (px). */
const EXPLOSION_FRAME = 40;

/** Explosão da bola de fogo: animação do pacote do tamanho da área, com o raio marcado no chão. */
export function showExplosion(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const area = scene.add.circle(x, y, radius, 0xff6a00, 0.25).setStrokeStyle(2, 0xffd36b, 0.8).setDepth(39);
  scene.tweens.add({ targets: area, alpha: 0, duration: 450, onComplete: () => area.destroy() });
  const blast = scene.add
    .sprite(x, y, FX.explosion)
    .setScale((radius * 2) / EXPLOSION_FRAME)
    .setDepth(40);
  blast.play(FX.explosion);
  blast.once("animationcomplete", () => blast.destroy());
}

/** Rastro de deslocamento (Investida, Passo ágil): nuvens de poeira do ponto de partida até o fim. */
export function showDashTrail(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const puffs = 4;
  for (let i = 0; i < puffs; i++) {
    const t = i / (puffs - 1);
    const puff = scene.add
      .sprite(fromX + (toX - fromX) * t, fromY + (toY - fromY) * t + 8, FX.smoke)
      .setScale(1.2)
      .setDepth(8)
      .setVisible(false);
    // As nuvens aparecem em sequência, acompanhando o herói.
    scene.time.delayedCall(i * 40, () => {
      puff.setVisible(true).play(FX.smoke);
      puff.once("animationcomplete", () => puff.destroy());
    });
  }
}

/** Anel que cresce do centro até o raio e some (escudo, golpe sísmico). */
function ring(scene: Phaser.Scene, x: number, y: number, radius: number, color: number, fill: number, ms: number): void {
  const c = scene.add.circle(x, y, radius, color, fill).setStrokeStyle(3, color, 0.9).setDepth(39).setScale(0.2);
  scene.tweens.add({ targets: c, scale: 1, alpha: 0, duration: ms, ease: "Cubic.Out", onComplete: () => c.destroy() });
}

/** Escudo do Cavaleiro ligando. */
export function showShield(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 34, 0x8fe3ff, 0.2, 400);
}

/** Golpe sísmico: onda de choque marrom e poeira em volta. */
export function showShockwave(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, 0xd9a35b, 0.3, 450);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const puff = scene.add.sprite(x + Math.cos(a) * radius * 0.7, y + Math.sin(a) * radius * 0.7, FX.smoke).setScale(1.4).setDepth(38);
    puff.play(FX.smoke);
    puff.once("animationcomplete", () => puff.destroy());
  }
}

/** Geada: círculo de gelo que fica um instante no chão. */
export function showFrost(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const area = scene.add.circle(x, y, radius, 0x9fdcff, 0.4).setStrokeStyle(3, 0xe6f8ff, 0.95).setDepth(7);
  scene.tweens.add({ targets: area, alpha: 0, delay: 250, duration: 600, onComplete: () => area.destroy() });
  ring(scene, x, y, radius, 0xe6f8ff, 0, 300);
}

/** Aviso do meteoro: círculo vermelho pulsando no chão até a queda. */
export function showMeteorWarning(scene: Phaser.Scene, x: number, y: number, radius: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0xff3b1f, 0.18).setStrokeStyle(3, 0xff6a3b, 0.9).setDepth(7);
  const core = scene.add.circle(x, y, radius, 0xff3b1f, 0.25).setDepth(7).setScale(0);
  // O miolo cresce até a borda no tempo exato da queda.
  scene.tweens.add({ targets: core, scale: 1, duration: ms, ease: "Linear" });
  scene.tweens.add({ targets: area, alpha: 0.5, duration: 160, yoyo: true, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    area.destroy();
    core.destroy();
  });
}

/** Impacto da Flecha do caçador no herói. */
export function showHunterHit(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 30, 0xffe066, 0.3, 350);
}

/** Palma curativa: clarão verde do tamanho da área. */
export function showHealBurst(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const area = scene.add.circle(x, y, radius, 0x6dff8a, 0.3).setStrokeStyle(2, 0xc9ffd4, 0.9).setDepth(39);
  scene.tweens.add({ targets: area, alpha: 0, duration: 500, onComplete: () => area.destroy() });
  ring(scene, x, y, radius, 0xc9ffd4, 0, 350);
}

/** Bênção: anel dourado que sai do Monge até o alcance. */
export function showBlessing(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, 0xffe28a, 0.15, 500);
  ring(scene, x, y, 34, 0xffe28a, 0.25, 400);
}

/** Santuário: círculo dourado-esverdeado no chão, pulsando, pelo tempo que dura. */
export function showSanctuary(scene: Phaser.Scene, x: number, y: number, radius: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0xb8f5a0, 0.18).setStrokeStyle(3, 0xffe28a, 0.9).setDepth(7);
  const pulse = scene.add.circle(x, y, radius, 0xffe28a, 0.15).setDepth(7).setScale(0.3);
  const glow = scene.tweens.add({ targets: pulse, scale: 1, alpha: 0, duration: 500, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    glow.stop();
    pulse.destroy();
    scene.tweens.add({ targets: area, alpha: 0, duration: 250, onComplete: () => area.destroy() });
  });
}

/** Bomba de fumaça: nuvem cinza escura. */
export function showSmokeBomb(scene: Phaser.Scene, x: number, y: number): void {
  for (let i = 0; i < 3; i++) {
    const puff = scene.add
      .sprite(x + (i - 1) * 10, y + 6 - (i % 2) * 8, FX.smoke)
      .setScale(1.8)
      .setTint(0x555566)
      .setDepth(45);
    puff.play(FX.smoke);
    puff.once("animationcomplete", () => puff.destroy());
  }
}

/** Marca da morte: X roxo em cima do alvo. */
export function showDeathMark(scene: Phaser.Scene, x: number, y: number): void {
  const g = scene.add.graphics({ x, y }).setDepth(45);
  g.lineStyle(4, 0xb04dff, 1);
  g.lineBetween(-16, -26, 16, 6);
  g.lineBetween(16, -26, -16, 6);
  scene.tweens.add({ targets: g, alpha: 0, duration: 500, delay: 150, onComplete: () => g.destroy() });
  ring(scene, x, y, 30, 0xb04dff, 0.25, 350);
}

/** Corte em arco: leque prateado à frente do Samurai, do tamanho do alcance. */
export function showSlashArc(
  scene: Phaser.Scene,
  x: number,
  y: number,
  dirX: number,
  dirY: number,
  range: number,
  angleDeg: number,
): void {
  const g = scene.add.graphics({ x, y }).setDepth(39);
  const mid = Math.atan2(dirY, dirX);
  const half = (angleDeg / 2) * (Math.PI / 180);
  g.fillStyle(0xe8eef5, 0.3).slice(0, 0, range, mid - half, mid + half).fillPath();
  g.lineStyle(4, 0xffffff, 0.95).beginPath().arc(0, 0, range * 0.92, mid - half, mid + half).strokePath();
  g.lineStyle(2, 0xc9d6e3, 0.8).beginPath().arc(0, 0, range * 0.7, mid - half * 0.8, mid + half * 0.8).strokePath();
  scene.tweens.add({ targets: g, alpha: 0, duration: 260, ease: "Quad.In", onComplete: () => g.destroy() });
}

/** Sede de batalha: anel vermelho que fecha no Samurai. */
export function showBloodlust(scene: Phaser.Scene, x: number, y: number): void {
  const c = scene.add.circle(x, y, 46, 0xe0403a, 0.1).setStrokeStyle(3, 0xff6a5f, 0.95).setDepth(39);
  scene.tweens.add({ targets: c, scale: 0.4, alpha: 0, duration: 380, ease: "Cubic.In", onComplete: () => c.destroy() });
}

/** Rastro dos Mil cortes: linha de cortes cruzados entre os dois pontos. */
export function showBladeTrail(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const g = scene.add.graphics().setDepth(39);
  const len = Math.hypot(toX - fromX, toY - fromY);
  const steps = Math.max(2, Math.round(len / 40));
  g.lineStyle(3, 0xffffff, 0.9);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = fromX + (toX - fromX) * t;
    const cy = fromY + (toY - fromY) * t;
    const s = i % 2 === 0 ? 12 : -12;
    g.lineBetween(cx - 12, cy - s, cx + 12, cy + s);
  }
  g.lineStyle(2, 0xc9d6e3, 0.6).lineBetween(fromX, fromY, toX, toY);
  scene.tweens.add({ targets: g, alpha: 0, duration: 320, onComplete: () => g.destroy() });
}

/** Linha quebrada entre dois pontos (raio). */
function bolt(g: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, jitter: number): void {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2 - y1) / len;
  const ny = (x2 - x1) / len;
  const segs = Math.max(3, Math.round(len / 22));
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const off = (Math.random() * 2 - 1) * jitter;
    pts.push({ x: x1 + (x2 - x1) * t + nx * off, y: y1 + (y2 - y1) * t + ny * off });
  }
  pts.push({ x: x2, y: y2 });
  g.beginPath();
  g.moveTo(pts[0]!.x, pts[0]!.y);
  for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
  g.strokePath();
}

/** Um salto do Raio em cadeia: raio amarelo de um ponto ao outro e um clarão no alvo. */
export function showLightning(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const g = scene.add.graphics().setDepth(46);
  g.lineStyle(6, 0x7fb8ff, 0.35);
  bolt(g, fromX, fromY - 10, toX, toY - 10, 10);
  g.lineStyle(2.5, 0xfff6b0, 1);
  bolt(g, fromX, fromY - 10, toX, toY - 10, 8);
  scene.tweens.add({ targets: g, alpha: 0, duration: 280, delay: 60, onComplete: () => g.destroy() });
  ring(scene, toX, toY, 24, 0xfff6b0, 0.3, 260);
}

/** Raízes: círculo de cipós no chão onde prendeu. */
export function showRoots(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const g = scene.add.graphics({ x, y }).setDepth(7);
  g.fillStyle(0x4f8a2b, 0.35).fillCircle(0, 0, radius);
  g.lineStyle(3, 0x6b4a22, 0.95).strokeCircle(0, 0, radius);
  g.lineStyle(3, 0x5fa83a, 1);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r1 = radius * (0.35 + Math.random() * 0.5);
    const bx = Math.cos(a) * r1;
    const by = Math.sin(a) * r1;
    g.lineBetween(bx, by, bx + Math.cos(a + 0.6) * 10, by - 14);
  }
  g.setScale(0.3);
  scene.tweens.add({ targets: g, scale: 1, duration: 140, ease: "Back.Out" });
  scene.tweens.add({ targets: g, alpha: 0, delay: 700, duration: 500, onComplete: () => g.destroy() });
}

/** Tempestade: nuvem escura no chão pelo tempo que dura. */
export function showStorm(scene: Phaser.Scene, x: number, y: number, radius: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0x2d3a5c, 0.28).setStrokeStyle(3, 0x9fc2ff, 0.8).setDepth(7);
  const shade = scene.tweens.add({ targets: area, alpha: 0.6, duration: 250, yoyo: true, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    shade.stop();
    scene.tweens.add({ targets: area, alpha: 0, duration: 250, onComplete: () => area.destroy() });
  });
}

/** Um raio da Tempestade: dois raios caindo do céu dentro da área e um clarão. */
export function showThunderStrike(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  const g = scene.add.graphics().setDepth(46);
  for (let i = 0; i < 2; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * radius * 0.8;
    const tx = x + Math.cos(a) * r;
    const ty = y + Math.sin(a) * r;
    g.lineStyle(6, 0x7fb8ff, 0.35);
    bolt(g, tx + 20, ty - 220, tx, ty, 14);
    g.lineStyle(2.5, 0xfff6b0, 1);
    bolt(g, tx + 20, ty - 220, tx, ty, 10);
  }
  scene.tweens.add({ targets: g, alpha: 0, duration: 220, delay: 60, onComplete: () => g.destroy() });
  const flash = scene.add.circle(x, y, radius, 0xfff6b0, 0.22).setDepth(8);
  scene.tweens.add({ targets: flash, alpha: 0, duration: 200, onComplete: () => flash.destroy() });
}

/** Brado real: onda dourada que sai da Princesa até o raio. */
export function showRoyalShout(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, 0xffd166, 0.22, 380);
  ring(scene, x, y, radius * 0.6, 0xfff1c1, 0.1, 280);
}

/**
 * Avanço do Chamado da coroa: rastro de luz dourada da Princesa até o herói atingido, com
 * faíscas ao longo do caminho e um anel no alvo (que fica preso).
 */
export function showRoyalCharge(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const streak = scene.add.graphics().setDepth(44);
  streak.lineStyle(26, 0xffb703, 0.2).lineBetween(fromX, fromY, toX, toY);
  streak.lineStyle(14, 0xffd166, 0.5).lineBetween(fromX, fromY, toX, toY);
  streak.lineStyle(5, 0xfff6d5, 1).lineBetween(fromX, fromY, toX, toY);
  scene.tweens.add({ targets: streak, alpha: 0, duration: 380, delay: 80, ease: "Quad.In", onComplete: () => streak.destroy() });
  const len = Math.hypot(toX - fromX, toY - fromY);
  const sparks = Math.max(3, Math.round(len / 45));
  for (let i = 0; i <= sparks; i++) {
    const t = i / sparks;
    const spark = scene.add
      .star(fromX + (toX - fromX) * t, fromY + (toY - fromY) * t, 4, 3, 9, 0xfffbe6, 1)
      .setStrokeStyle(2, 0xffb703, 1)
      .setDepth(45)
      .setScale(0.4);
    // As faíscas acendem em sequência, acompanhando a Princesa, e sobem apagando.
    scene.tweens.add({
      targets: spark,
      scale: 1.1,
      y: spark.y - 14,
      alpha: 0,
      angle: 90,
      delay: i * 25,
      duration: 380,
      ease: "Quad.Out",
      onComplete: () => spark.destroy(),
    });
  }
  ring(scene, toX, toY, 40, 0xffd166, 0.3, 360);
}

/** Aviso do Decreto real: área dourada no chão com o centro (que atordoa) marcado, até cair. */
export function showDecreeWarning(scene: Phaser.Scene, x: number, y: number, radius: number, center: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0xffd166, 0.14).setStrokeStyle(3, 0xffd166, 0.9).setDepth(7);
  const inner = scene.add.circle(x, y, center, 0xff9f1c, 0.25).setStrokeStyle(2, 0xfff1c1, 0.95).setDepth(7);
  const fill = scene.add.circle(x, y, radius, 0xffd166, 0.2).setDepth(7).setScale(0);
  scene.tweens.add({ targets: fill, scale: 1, duration: ms, ease: "Linear" });
  scene.tweens.add({ targets: [area, inner], alpha: 0.5, duration: 140, yoyo: true, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    area.destroy();
    inner.destroy();
    fill.destroy();
  });
}

/** Decreto real caiu: coroa de luz no centro e anel até a borda. */
export function showDecree(scene: Phaser.Scene, x: number, y: number, radius: number, center: number): void {
  ring(scene, x, y, radius, 0xffd166, 0.25, 420);
  const flash = scene.add.circle(x, y, center, 0xfff1c1, 0.55).setDepth(39);
  scene.tweens.add({ targets: flash, alpha: 0, scale: 1.3, duration: 450, onComplete: () => flash.destroy() });
  const g = scene.add.graphics({ x, y: y - 10 }).setDepth(46);
  g.fillStyle(0xffd166, 1).lineStyle(2, 0x8a5a00, 1);
  const crown = [
    { x: -18, y: 6 }, { x: -18, y: -10 }, { x: -9, y: -2 }, { x: 0, y: -16 },
    { x: 9, y: -2 }, { x: 18, y: -10 }, { x: 18, y: 6 },
  ];
  g.beginPath();
  g.moveTo(crown[0]!.x, crown[0]!.y);
  for (const p of crown.slice(1)) g.lineTo(p.x, p.y);
  g.closePath();
  g.fillPath();
  g.strokePath();
  scene.tweens.add({ targets: g, y: y - 40, alpha: 0, duration: 650, ease: "Quad.Out", onComplete: () => g.destroy() });
}

/** Cor do veneno do Envenenador (nuvem, cuspe, bolhas). */
export const POISON_COLOR = 0x7bd64a;

/**
 * Troca de pele: a casca solta escamas verdes onde ficou e o rastro do avanço some num chiado
 * (quem vê do time inimigo só enxerga a casca parada e o rastro).
 */
export function showSkinShed(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const scale = scene.add
      .ellipse(fromX + Math.cos(a) * 6, fromY + 4 + Math.sin(a) * 4, 7, 4, 0xb7e07a, 0.9)
      .setStrokeStyle(1, 0x3d6b22, 1)
      .setDepth(44)
      .setRotation(a);
    scene.tweens.add({
      targets: scale,
      x: fromX + Math.cos(a) * 26,
      y: fromY + 4 + Math.sin(a) * 14,
      alpha: 0,
      duration: 450,
      ease: "Quad.Out",
      onComplete: () => scale.destroy(),
    });
  }
  const trail = scene.add.graphics().setDepth(8);
  trail.lineStyle(6, POISON_COLOR, 0.35).lineBetween(fromX, fromY + 8, toX, toY + 8);
  scene.tweens.add({ targets: trail, alpha: 0, duration: 400, onComplete: () => trail.destroy() });
}

/** Nuvem de veneno da casca: bolo verde no chão, borbulhando, pelo tempo que dura. */
export function showPoisonCloud(scene: Phaser.Scene, x: number, y: number, radius: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, POISON_COLOR, 0.28).setStrokeStyle(2, 0x3d6b22, 0.8).setDepth(39);
  const puffs: Phaser.GameObjects.Sprite[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const puff = scene.add
      .sprite(x + Math.cos(a) * radius * 0.45, y + Math.sin(a) * radius * 0.35, FX.smoke)
      .setScale(2.2)
      .setTint(POISON_COLOR)
      .setAlpha(0.7)
      .setDepth(40);
    puff.play({ key: FX.smoke, repeat: -1 });
    puffs.push(puff);
  }
  const wobble = scene.tweens.add({ targets: area, scale: 1.06, duration: 300, yoyo: true, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    wobble.stop();
    puffs.forEach((p) => p.destroy());
    scene.tweens.add({ targets: area, alpha: 0, duration: 250, onComplete: () => area.destroy() });
  });
}

/** Erupção: o veneno estoura no alvo (bolhas verdes para cima) com um fio do Envenenador até ele. */
export function showEruption(scene: Phaser.Scene, fromX: number, fromY: number, x: number, y: number): void {
  const line = scene.add.graphics().setDepth(44);
  line.lineStyle(2, POISON_COLOR, 0.6).lineBetween(fromX, fromY - 8, x, y - 8);
  scene.tweens.add({ targets: line, alpha: 0, duration: 300, onComplete: () => line.destroy() });
  ring(scene, x, y, 40, POISON_COLOR, 0.35, 450);
  for (let i = 0; i < 6; i++) {
    const bubble = scene.add
      .circle(x + (i - 2.5) * 6, y, 3 + (i % 3), POISON_COLOR, 0.9)
      .setStrokeStyle(1, 0xe8ffd0, 0.9)
      .setDepth(46);
    scene.tweens.add({
      targets: bubble,
      y: y - 30 - (i % 3) * 10,
      alpha: 0,
      duration: 500 + i * 40,
      ease: "Quad.Out",
      onComplete: () => bubble.destroy(),
    });
  }
}

/** Salto brutal: marca no chão onde o Berserker vai cair. */
export function showLeapTarget(scene: Phaser.Scene, x: number, y: number, radius: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0xc0392b, 0.15).setStrokeStyle(2, 0xff7b5c, 0.8).setDepth(7);
  scene.tweens.add({ targets: area, alpha: 0.4, duration: ms, onComplete: () => area.destroy() });
}

/** Queda do Salto brutal: poeira e onda de choque vermelha. */
export function showLeapImpact(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, 0xc0392b, 0.3, 400);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const puff = scene.add.sprite(x + Math.cos(a) * radius * 0.6, y + 8 + Math.sin(a) * radius * 0.4, FX.smoke).setScale(1.3).setDepth(38);
    puff.play(FX.smoke);
    puff.once("animationcomplete", () => puff.destroy());
  }
}

/** Grito aterrorizante: duas ondas roxas que saem do Berserker até o alcance. */
export function showWarCry(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, 0x8e44ad, 0.18, 450);
  scene.time.delayedCall(120, () => ring(scene, x, y, radius * 0.75, 0xc39bd3, 0, 380));
}

/** Fúria imortal ligando: explosão vermelha em volta do Berserker. */
export function showUndying(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 46, 0xff3b1f, 0.35, 500);
  ring(scene, x, y, 28, 0xffd36b, 0.2, 350);
}

/** Retorno à base: coluna de luz subindo e anel no chão (onde o herói sumiu e onde apareceu). */
export function showRecall(scene: Phaser.Scene, x: number, y: number, color: number): void {
  ring(scene, x, y + 8, 46, color, 0.25, 500);
  const beam = scene.add.rectangle(x, y + 10, 30, 10, 0xeaf6ff, 0.75).setOrigin(0.5, 1).setDepth(39);
  scene.tweens.add({
    targets: beam,
    displayHeight: 140,
    alpha: 0,
    duration: 550,
    ease: "Cubic.Out",
    onComplete: () => beam.destroy(),
  });
}

/** Slime se dividindo: respingos de gosma azul saindo do ponto. */
export function showSlimeSplit(scene: Phaser.Scene, x: number, y: number): void {
  const ring = scene.add.circle(x, y + 6, 10, 0x6cc6f0, 0.45).setDepth(9).setScale(1, 0.55);
  scene.tweens.add({ targets: ring, scale: 3.2, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
  for (let i = 0; i < 7; i++) {
    const angle = (Math.PI * 2 * i) / 7 + Math.random() * 0.4;
    const drop = scene.add.circle(x, y, 3 + Math.random() * 2, i % 2 ? 0x9be0ff : 0x3f9fd6, 1).setDepth(45);
    scene.tweens.add({
      targets: drop,
      x: x + Math.cos(angle) * (26 + Math.random() * 14),
      y: y + Math.sin(angle) * (18 + Math.random() * 10),
      alpha: 0,
      scale: 0.4,
      duration: 420,
      ease: "Quad.easeOut",
      onComplete: () => drop.destroy(),
    });
  }
}

/** Cor das habilidades da Coruja (noite). */
export const OWL_COLOR = 0x7b4fd6;

/**
 * Mergulho da Coruja: a sombra cresce no chão onde ela vai cair (o centro, que atordoa, mais escuro)
 * pelo tempo que ela fica no ar.
 */
export function showDiveWarning(scene: Phaser.Scene, x: number, y: number, radius: number, center: number, ms: number): void {
  const area = scene.add.circle(x, y, radius, 0x1b1030, 0.18).setStrokeStyle(2, OWL_COLOR, 0.8).setDepth(7);
  const inner = scene.add.circle(x, y, center, 0x1b1030, 0.3).setStrokeStyle(2, 0xc9b6ff, 0.9).setDepth(7);
  const shadow = scene.add.ellipse(x, y + 6, 40, 16, 0x000000, 0.45).setDepth(8).setScale(0.2);
  scene.tweens.add({ targets: shadow, scale: 1.2, duration: ms, ease: "Quad.In" });
  scene.tweens.add({ targets: [area, inner], alpha: 0.55, duration: 160, yoyo: true, repeat: -1 });
  scene.time.delayedCall(ms, () => {
    area.destroy();
    inner.destroy();
    shadow.destroy();
  });
}

/** A Coruja subindo: penas saindo de onde ela estava. */
export function showTakeoff(scene: Phaser.Scene, x: number, y: number): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const f = scene.add.ellipse(x, y, 8, 3, i % 2 ? 0x3b2a5c : OWL_COLOR, 0.9).setRotation(a).setDepth(44);
    scene.tweens.add({
      targets: f,
      x: x + Math.cos(a) * 26,
      y: y - 20 + Math.sin(a) * 12,
      alpha: 0,
      duration: 500,
      ease: "Quad.Out",
      onComplete: () => f.destroy(),
    });
  }
}

/** A Coruja caiu: onda escura e poeira. */
export function showDiveImpact(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, radius, OWL_COLOR, 0.3, 420);
  ring(scene, x, y, radius * 0.45, 0xc9b6ff, 0.25, 300);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const puff = scene.add.sprite(x + Math.cos(a) * radius * 0.6, y + 8 + Math.sin(a) * radius * 0.4, FX.smoke).setScale(1.3).setTint(0x9a85c8).setDepth(38);
    puff.play(FX.smoke);
    puff.once("animationcomplete", () => puff.destroy());
  }
}

/** Marca do Rasante gasta: estalo roxo no alvo. */
export function showMarkBurst(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y - 6, 26, OWL_COLOR, 0.35, 320);
}

/** Leque de lâminas ligando: facas girando em volta do Malabarista. */
export function showBladeFan(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 40, 0xffb347, 0.2, 420);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const k = scene.add.image(x, y, FX.kunai).setScale(2).setRotation(a).setDepth(46);
    scene.tweens.add({
      targets: k,
      x: x + Math.cos(a) * 36,
      y: y + Math.sin(a) * 36,
      rotation: a + Math.PI * 2,
      alpha: 0,
      duration: 480,
      ease: "Quad.Out",
      onComplete: () => k.destroy(),
    });
  }
}

/** A faca bumerangue voltou como crítico: estalo laranja no herói. */
export function showBoomerangCrit(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y - 6, 30, 0xff8c1a, 0.35, 320);
}

/** Açoite do Carcereiro: leque cinza-ferro à frente, com elos de corrente na borda. */
export function showChainLash(scene: Phaser.Scene, x: number, y: number, dirX: number, dirY: number, range: number, angleDeg: number): void {
  const g = scene.add.graphics({ x, y }).setDepth(39);
  const mid = Math.atan2(dirY, dirX);
  const half = (angleDeg / 2) * (Math.PI / 180);
  g.fillStyle(0x6b7380, 0.28).slice(0, 0, range, mid - half, mid + half).fillPath();
  for (let i = 0; i <= 8; i++) {
    const a = mid - half + (i / 8) * half * 2;
    g.fillStyle(0x2b2f36, 1).fillCircle(Math.cos(a) * range * 0.9, Math.sin(a) * range * 0.9, 4);
    g.fillStyle(0xc9d1da, 1).fillCircle(Math.cos(a) * range * 0.9, Math.sin(a) * range * 0.9, 2.5);
  }
  scene.tweens.add({ targets: g, alpha: 0, duration: 300, ease: "Quad.In", onComplete: () => g.destroy() });
}

/** Terceiro grilhão: argolas de ferro se fechando em volta dos pés. */
export function showShackleLock(scene: Phaser.Scene, x: number, y: number): void {
  const c = scene.add.ellipse(x, y + 10, 56, 24).setStrokeStyle(4, 0xc9d1da, 1).setDepth(39);
  scene.tweens.add({ targets: c, scaleX: 0.55, scaleY: 0.55, duration: 220, ease: "Cubic.In" });
  scene.tweens.add({ targets: c, alpha: 0, delay: 600, duration: 300, onComplete: () => c.destroy() });
}

/** A corrente do Elo esticou: rastro de ferro do herói até onde ele é puxado. */
export function showChainPull(scene: Phaser.Scene, fromX: number, fromY: number, toX: number, toY: number): void {
  const g = scene.add.graphics().setDepth(44);
  g.lineStyle(6, 0x2b2f36, 0.9).lineBetween(fromX, fromY - 8, toX, toY - 8);
  g.lineStyle(3, 0xffd166, 1).lineBetween(fromX, fromY - 8, toX, toY - 8);
  scene.tweens.add({ targets: g, alpha: 0, duration: 350, onComplete: () => g.destroy() });
}

/** O sentenciado morreu: clarão vermelho e a cura do Carcereiro aparece pelo número verde. */
export function showSentenceDone(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 46, 0xd23b3b, 0.3, 450);
}

/** Ressaca: respingo de água onde o empurrado bateu. */
export function showSplash(scene: Phaser.Scene, x: number, y: number): void {
  ring(scene, x, y, 34, 0x4fc3f7, 0.35, 380);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const drop = scene.add.circle(x, y, 4, 0xd6f3ff, 1).setDepth(45);
    scene.tweens.add({
      targets: drop,
      x: x + Math.cos(a) * 30,
      y: y + Math.sin(a) * 22 - 10,
      alpha: 0,
      duration: 360,
      ease: "Quad.Out",
      onComplete: () => drop.destroy(),
    });
  }
}

/** A bolha estourou: anel d'água até a área do empurrão (sem empurrão, só o estouro). */
export function showBubblePop(scene: Phaser.Scene, x: number, y: number, radius: number): void {
  ring(scene, x, y, Math.max(radius, 30), 0x4fc3f7, 0.25, 400);
  ring(scene, x, y, 26, 0xd6f3ff, 0.3, 250);
}
