// `pnpm stats`: resumo dos registros de partida (.jsonl de MATCHES_DIR, das salas e do `pnpm sim`).
//
//   pnpm stats --formato 2 --humanos
//
// --pasta     onde procurar os .jsonl (com as subpastas, como sim/). Padrão MATCHES_DIR.
// --desde     AAAA-MM-DD (dia em que a partida começou, inclusive).
// --ate       AAAA-MM-DD (inclusive).
// --formato   1 a 4.
// --humanos   só partidas com gente (e, por herói, só quem jogou com gente).
// --sim       só simulações.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { MatchLog } from "@moba/shared";
import { MATCHES_DIR } from "../src/matchLog";
import { filterLogs, statsReport, type StatsFilter } from "../src/statsReport";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function readLogs(dir: string): Promise<{ logs: MatchLog[]; files: number; bad: number }> {
  let entries: string[];
  try {
    entries = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".jsonl"));
  } catch {
    fail(`Não achei a pasta ${dir}`);
  }
  const logs: MatchLog[] = [];
  let bad = 0;
  for (const file of entries) {
    const text = await readFile(path.join(dir, file), "utf8");
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        logs.push(JSON.parse(line) as MatchLog);
      } catch {
        bad += 1;
      }
    }
  }
  return { logs, files: entries.length, bad };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      pasta: { type: "string" },
      desde: { type: "string" },
      ate: { type: "string" },
      formato: { type: "string" },
      humanos: { type: "boolean", default: false },
      sim: { type: "boolean", default: false },
    },
  });
  if (values.humanos && values.sim) fail("Use --humanos ou --sim, não os dois.");
  for (const key of ["desde", "ate"] as const) {
    if (values[key] !== undefined && !DAY.test(values[key])) fail(`--${key} precisa ser AAAA-MM-DD`);
  }
  const teamSize = values.formato === undefined ? undefined : Number(values.formato);
  if (teamSize !== undefined && (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 4)) fail("--formato precisa ser de 1 a 4");

  const dir = path.resolve(values.pasta ?? MATCHES_DIR);
  const { logs, files, bad } = await readLogs(dir);
  const filter: StatsFilter = {
    since: values.desde,
    until: values.ate,
    teamSize,
    only: values.humanos ? "humanos" : values.sim ? "sim" : undefined,
  };
  const chosen = filterLogs(logs, filter);
  console.log(`${logs.length} partida(s) em ${files} arquivo(s) de ${dir}${bad ? ` (${bad} linha(s) ilegível(is) ignorada(s))` : ""}`);
  console.log("");
  console.log(statsReport(chosen, filter.only === "humanos"));
}

await main();
