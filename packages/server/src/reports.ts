// Relatos de problemas mandados de dentro do jogo (botão "Relatar" / F8 no HUD).
// O cliente faz POST em REPORT.path com o texto, a categoria, o print da tela e informações do
// navegador; o servidor junta o estado da partida (congelado quando o painel abriu) e grava tudo em
// REPORTS_DIR: um .json por relato e, se veio print, um .jpg com o mesmo nome.

import { mkdir, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { REPORT, REPORT_CATEGORIES, isReportCategory, type ReportCategory } from "@moba/shared";

/** Pasta dos relatos. Padrão: `reports/` dentro do pacote do servidor (fora do git). */
export const REPORTS_DIR = path.resolve(process.env.REPORTS_DIR ?? "reports");

const JPEG_PREFIX = "data:image/jpeg;base64,";
/** O corpo inteiro (print + texto + JSON) não passa disto. */
const MAX_BODY_BYTES = REPORT.maxScreenshotChars + REPORT.maxClientInfoChars + 20_000;

export interface ParsedReport {
  roomId: string;
  sessionId: string;
  category: ReportCategory;
  text: string;
  screenshot: Buffer | null;
  client: Record<string, unknown>;
}

/** Valida o corpo do POST. Devolve o motivo em texto quando não serve. */
export function parseReport(body: unknown): ParsedReport | string {
  if (typeof body !== "object" || body === null) return "corpo inválido";
  const b = body as Record<string, unknown>;
  if (typeof b.roomId !== "string" || b.roomId.length > 16) return "sala inválida";
  if (typeof b.sessionId !== "string" || b.sessionId.length > 64) return "jogador inválido";
  if (!isReportCategory(b.category)) return "categoria inválida";
  if (typeof b.text !== "string") return "texto inválido";
  const text = b.text.trim().slice(0, REPORT.maxTextLength);
  if (!text) return "escreva o que aconteceu";

  let screenshot: Buffer | null = null;
  if (b.screenshot !== undefined && b.screenshot !== "") {
    if (typeof b.screenshot !== "string" || !b.screenshot.startsWith(JPEG_PREFIX)) return "print inválido";
    if (b.screenshot.length > REPORT.maxScreenshotChars) return "print grande demais";
    screenshot = Buffer.from(b.screenshot.slice(JPEG_PREFIX.length), "base64");
  }

  let client: Record<string, unknown> = {};
  if (typeof b.client === "object" && b.client !== null && !Array.isArray(b.client)) {
    if (JSON.stringify(b.client).length > REPORT.maxClientInfoChars) return "informações do navegador grandes demais";
    client = b.client as Record<string, unknown>;
  }
  return { roomId: b.roomId, sessionId: b.sessionId, category: b.category, text, screenshot, client };
}

/** Quem pode relatar quanto: um a cada REPORT.cooldownSeconds e no máximo REPORT.maxPerPlayer. */
export class ReportLimiter {
  private readonly seen = new Map<string, { last: number; count: number }>();

  /** Registra e devolve se pode; `key` identifica o jogador (sala + sessão). */
  allow(key: string, now: number): boolean {
    const entry = this.seen.get(key);
    if (entry && (now - entry.last < REPORT.cooldownSeconds * 1000 || entry.count >= REPORT.maxPerPlayer)) return false;
    this.seen.set(key, { last: now, count: (entry?.count ?? 0) + 1 });
    return true;
  }
}

/** O que a sala informa sobre a partida para um relato (ver MatchRoom.reportContext). */
export interface ReportContext {
  reporter: { name: string; team: string; heroType: string; level: number; dead: boolean; x: number; y: number };
  /** Relógio da partida (m:ss) quando o painel abriu. */
  clock: string;
  phase: string;
  /** Últimos acontecimentos (abates, torres, runas, Ciclope, níveis). */
  recentEvents: unknown[];
  /** Resumo da última morte de quem relatou (dano por fonte), ou null se não morreu ainda. */
  lastDeathRecap: unknown;
  /** Estado inteiro da partida (MatchState em JSON). */
  state: unknown;
}

/** Tempo de partida em m:ss. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Data e hora locais em formato de nome de arquivo: 2026-11-18_14-03-27. */
export function fileStamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}` +
    `_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`
  );
}

/** Nome do jogador seguro para nome de arquivo. */
function slug(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 16) || "jogador"
  );
}

/** Grava o relato. Devolve o nome base dos arquivos (sem extensão). */
export async function saveReport(dir: string, report: ParsedReport, context: ReportContext, now: Date): Promise<string> {
  await mkdir(dir, { recursive: true });
  const base = `${fileStamp(now)}_${report.roomId}_${slug(context.reporter.name)}`;
  const shot = report.screenshot ? `${base}.jpg` : null;
  if (report.screenshot) await writeFile(path.join(dir, `${base}.jpg`), report.screenshot);
  const json = {
    // Resumo primeiro, para ler o arquivo de cima.
    quando: now.toISOString(),
    sala: report.roomId,
    jogador: context.reporter.name,
    heroi: context.reporter.heroType,
    time: context.reporter.team,
    nivel: context.reporter.level,
    categoria: REPORT_CATEGORIES[report.category],
    texto: report.text,
    relogio: context.clock,
    fase: context.phase,
    posicao: { x: Math.round(context.reporter.x), y: Math.round(context.reporter.y), morto: context.reporter.dead },
    print: shot,
    navegador: report.client,
    eventosRecentes: context.recentEvents,
    estado: context.state,
  };
  await writeFile(path.join(dir, `${base}.json`), `${JSON.stringify(json, null, 2)}\n`);
  return base;
}

/** Lê o corpo da requisição até `limit` bytes; passou disso, devolve null. */
function readBody(req: IncomingMessage, limit: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function reply(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS });
  res.end(JSON.stringify(body));
}

/** Em dev o cliente (porta 5173) e o servidor (2567) têm origens diferentes. */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

/** Resposta ao "preflight" do navegador antes do POST. */
export function handleReportPreflight(_req: IncomingMessage, res: ServerResponse): void {
  res.writeHead(204, CORS_HEADERS);
  res.end();
}

export interface ReportDeps {
  /** Contexto da partida para esse jogador, ou null se a sala ou o jogador não existem. */
  context(roomId: string, sessionId: string): ReportContext | null;
  dir: string;
  limiter: ReportLimiter;
  now(): Date;
}

/** POST de um relato. Só aceita de quem está numa sala aberta (evita lixo de fora do jogo). */
export async function handleReport(req: IncomingMessage, res: ServerResponse, deps: ReportDeps): Promise<void> {
  try {
    const raw = await readBody(req, MAX_BODY_BYTES);
    if (raw === null) return reply(res, 413, { ok: false, error: "relato grande demais" });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(res, 400, { ok: false, error: "corpo inválido" });
    }
    const report = parseReport(body);
    if (typeof report === "string") return reply(res, 400, { ok: false, error: report });
    const context = deps.context(report.roomId, report.sessionId);
    if (!context) return reply(res, 403, { ok: false, error: "sala ou jogador não encontrado" });
    const now = deps.now();
    if (!deps.limiter.allow(`${report.roomId}:${report.sessionId}`, now.getTime())) {
      return reply(res, 429, { ok: false, error: `espere ${REPORT.cooldownSeconds} s entre um relato e outro` });
    }
    const base = await saveReport(deps.dir, report, context, now);
    console.log(
      `[sala ${report.roomId}] relato de ${context.reporter.name} (${REPORT_CATEGORIES[report.category]}, ${context.clock}): ` +
        `"${report.text.slice(0, 80)}" → ${path.join(deps.dir, base)}.json`,
    );
    reply(res, 200, { ok: true, id: base });
  } catch (err) {
    console.error("Erro ao salvar relato:", err);
    reply(res, 500, { ok: false, error: "erro no servidor" });
  }
}
