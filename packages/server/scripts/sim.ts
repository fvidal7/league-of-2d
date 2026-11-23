// `pnpm sim`: partidas só de bots em lote, sem rede, o mais rápido que der. Grava cada partida no
// mesmo formato do registro das salas (matchLog.ts), com modo "sim", e no fim imprime duração,
// vitórias por lado, custo do tick e tamanho do patch.
//
//   pnpm sim --formato 2 --partidas 30 --minutos 30
//
// --formato   1 a 4 (1v1 a 4v4; o mapa é o do formato, como nas salas). Padrão 2.
// --partidas  quantas partidas. Padrão 10.
// --minutos   limite de cada partida (minutos de jogo); quem passa termina com motivo "limite". Padrão 30.
// --saida     pasta dos registros. Padrão MATCHES_DIR/sim.
// --sem-gravar não grava os registros (só o resumo).
// --dificuldade dos bots: facil, normal ou dificil (BOT_DIFFICULTY). Padrão normal.
//
// Sem semente: os bots sorteiam com Math.random, então a comparação é por amostra grande (30 ou mais).

import path from "node:path";
import { parseArgs } from "node:util";
import { Encoder } from "@colyseus/schema";
import { BOT_DIFFICULTIES, LOBBY, TICK_MS, isBotDifficulty, mapForTeamSize, type BotDifficulty, type MatchLog } from "@moba/shared";
import { MatchState } from "@moba/shared/schema";
import { MATCHES_DIR, MatchRecorder, appendMatchLog } from "../src/matchLog";
import { formatClock } from "../src/reports";
import { average, percentile } from "../src/statsReport";
import { fillWithBots, startMatch } from "../src/systems/lobby";
import { simulate } from "../src/systems/simulate";
import { createWorld } from "../src/world";

interface SimResult {
  log: MatchLog;
  /** Custo de cada tick (ms de CPU). */
  tickMs: number[];
  /** Tamanho de cada patch (bytes). */
  patchBytes: number[];
}

function intArg(value: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    console.error(`--${name} precisa ser um número inteiro de ${min} a ${max}`);
    process.exit(1);
  }
  return n;
}

/** Uma partida só de bots, do começo até o nexus cair ou o limite. */
function runMatch(index: number, teamSize: number, limitMinutes: number, difficulty: BotDifficulty): SimResult {
  const state = new MatchState();
  state.teamSize = teamSize;
  state.botDifficulty = difficulty;
  const world = createWorld(state);
  fillWithBots(world, { devSolo: true });
  startMatch(world);
  const recorder = new MatchRecorder(`SIM${index}`, "sim");
  recorder.start(new Date());
  const encoder = new Encoder(state);
  encoder.encodeAll(); // a sincronização inicial não conta como patch
  encoder.discardChanges();

  const tickMs: number[] = [];
  const patchBytes: number[] = [];
  const limitMs = limitMinutes * 60_000;
  while (state.phase === "playing" && state.time < limitMs) {
    const t0 = performance.now();
    simulate(world, TICK_MS);
    tickMs.push(performance.now() - t0);
    for (const event of world.events) recorder.observe(event, state.time);
    world.events.length = 0;
    patchBytes.push(encoder.encode().length);
    encoder.discardChanges();
  }
  const log = recorder.finish(world, new Date(), state.phase === "ended" ? world.endReason || "nexus" : "limite");
  return { log, tickMs, patchBytes };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      formato: { type: "string" },
      partidas: { type: "string" },
      minutos: { type: "string" },
      saida: { type: "string" },
      "sem-gravar": { type: "boolean", default: false },
      dificuldade: { type: "string" },
    },
  });
  const teamSize = intArg(values.formato, 2, 1, LOBBY.maxPerTeam, "formato");
  const count = intArg(values.partidas, 10, 1, 10_000, "partidas");
  const limitMinutes = intArg(values.minutos, 30, 1, 240, "minutos");
  const dir = path.resolve(values.saida ?? path.join(MATCHES_DIR, "sim"));
  const save = !values["sem-gravar"];
  const difficulty = values.dificuldade ?? "normal";
  if (!isBotDifficulty(difficulty)) {
    console.error(`--dificuldade precisa ser ${BOT_DIFFICULTIES.join(", ")}`);
    process.exit(1);
  }

  console.log(
    `Simulando ${count} partida(s) ${teamSize}v${teamSize} (${mapForTeamSize(teamSize)}), bots ${difficulty}, limite de ${limitMinutes} min` +
      (save ? `, registros em ${dir}` : ""),
  );

  const started = performance.now();
  const results: SimResult[] = [];
  for (let i = 1; i <= count; i++) {
    const result = runMatch(i, teamSize, limitMinutes, difficulty);
    results.push(result);
    if (save) await appendMatchLog(dir, result.log);
    const { log } = result;
    const end = log.endReason === "limite" ? "limite" : `vitória ${log.winner === "blue" ? "azul" : "vermelho"}`;
    console.log(`  ${String(i).padStart(3)}. ${formatClock(log.durationMs).padStart(6)}  ${end}  abates ${log.killsBlue}x${log.killsRed}`);
  }

  const finished = results.filter((r) => r.log.endReason !== "limite");
  const durations = finished.map((r) => r.log.durationMs).sort((a, b) => a - b);
  const ticks = results.flatMap((r) => r.tickMs).sort((a, b) => a - b);
  const patches = results.flatMap((r) => r.patchBytes);
  const wins = { blue: 0, red: 0 };
  for (const r of finished) if (r.log.winner) wins[r.log.winner] += 1;
  const avgPatch = average(patches);

  console.log("");
  console.log(`Partidas: ${count} (${finished.length} terminaram, ${count - finished.length} passaram de ${limitMinutes}:00)`);
  if (durations.length > 0) {
    console.log(
      `Duração das que terminaram: mediana ${formatClock(percentile(durations, 0.5))}, p90 ${formatClock(percentile(durations, 0.9))}` +
        ` (de ${formatClock(durations[0]!)} a ${formatClock(durations[durations.length - 1]!)})`,
    );
  }
  console.log(`Vitórias: azul ${wins.blue} × ${wins.red} vermelho`);
  console.log(
    `Tick (${ticks.length} ao todo): média ${average(ticks).toFixed(2)} ms, p99 ${percentile(ticks, 0.99).toFixed(2)} ms,` +
      ` máximo ${(ticks[ticks.length - 1] ?? 0).toFixed(1)} ms (limite ${TICK_MS} ms)`,
  );
  console.log(
    `Patch: média ${avgPatch.toFixed(0)} bytes por tick (~${((avgPatch * (1000 / TICK_MS) * 8) / 1000).toFixed(0)} kbps por jogador)`,
  );
  console.log(`Tempo real: ${((performance.now() - started) / 1000).toFixed(1)} s`);
}

await main();
