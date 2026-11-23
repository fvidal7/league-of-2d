import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { REPORT } from "@moba/shared";
import { ReportLimiter, fileStamp, formatClock, parseReport, saveReport, type ReportContext } from "./reports";

const JPEG = "data:image/jpeg;base64,";

function body(extra: Record<string, unknown> = {}) {
  return { roomId: "K7QF", sessionId: "abc", category: "bug", text: "  minion travou na ponte  ", client: { fps: 60 }, ...extra };
}

const context: ReportContext = {
  reporter: { name: "Fê Vidal!", team: "blue", heroType: "maga", level: 4, dead: false, x: 1200.4, y: 480.6 },
  clock: "7:05",
  phase: "playing",
  recentEvents: [{ tipo: "kill" }],
  lastDeathRecap: null,
  state: { phase: "playing" },
};

describe("relatos", () => {
  it("aceita um relato válido e limpa o texto", () => {
    const r = parseReport(body({ screenshot: `${JPEG}${Buffer.from("oi").toString("base64")}` }));
    expect(typeof r).toBe("object");
    if (typeof r === "string") return;
    expect(r.text).toBe("minion travou na ponte");
    expect(r.screenshot?.toString()).toBe("oi");
    expect(r.client).toEqual({ fps: 60 });
  });

  it("recusa categoria desconhecida, texto vazio e print que não é JPEG", () => {
    expect(parseReport(body({ category: "xingamento" }))).toBe("categoria inválida");
    expect(parseReport(body({ text: "   " }))).toBe("escreva o que aconteceu");
    expect(parseReport(body({ screenshot: "data:image/png;base64,AAAA" }))).toBe("print inválido");
    expect(parseReport(body({ screenshot: JPEG + "A".repeat(REPORT.maxScreenshotChars) }))).toBe("print grande demais");
    expect(parseReport(null)).toBe("corpo inválido");
  });

  it("corta o texto longo", () => {
    const r = parseReport(body({ text: "x".repeat(REPORT.maxTextLength + 50) }));
    expect(typeof r !== "string" && r.text.length).toBe(REPORT.maxTextLength);
  });

  it("limita a frequência e a quantidade por jogador", () => {
    const limiter = new ReportLimiter();
    const gap = REPORT.cooldownSeconds * 1000;
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("a", gap - 1)).toBe(false);
    expect(limiter.allow("b", 1)).toBe(true); // outro jogador não espera
    let t = gap;
    for (let i = 1; i < REPORT.maxPerPlayer; i++, t += gap) expect(limiter.allow("a", t)).toBe(true);
    expect(limiter.allow("a", t + gap)).toBe(false);
  });

  it("relógio e nome de arquivo", () => {
    expect(formatClock(425_900)).toBe("7:05");
    expect(fileStamp(new Date(2026, 10, 18, 9, 3, 7))).toBe("2026-11-18_09-03-07");
  });

  describe("gravação", () => {
    let dir = "";
    afterEach(async () => {
      if (dir) await rm(dir, { recursive: true, force: true });
    });

    it("grava o .json com o resumo e o .jpg do print", async () => {
      dir = await mkdtemp(path.join(tmpdir(), "relatos-"));
      const r = parseReport(body({ screenshot: `${JPEG}${Buffer.from("jpg").toString("base64")}` }));
      if (typeof r === "string") throw new Error(r);
      const base = await saveReport(dir, r, context, new Date(2026, 10, 18, 9, 3, 7));
      expect(base).toBe("2026-11-18_09-03-07_K7QF_Fe-Vidal");
      expect((await readdir(dir)).sort()).toEqual([`${base}.jpg`, `${base}.json`]);
      const json = JSON.parse(await readFile(path.join(dir, `${base}.json`), "utf8"));
      expect(json).toMatchObject({
        sala: "K7QF",
        jogador: "Fê Vidal!",
        categoria: "Bug",
        texto: "minion travou na ponte",
        relogio: "7:05",
        posicao: { x: 1200, y: 481, morto: false },
        print: `${base}.jpg`,
      });
      expect(await readFile(path.join(dir, `${base}.jpg`), "utf8")).toBe("jpg");
    });

    it("sem print, só o .json", async () => {
      dir = await mkdtemp(path.join(tmpdir(), "relatos-"));
      const r = parseReport(body());
      if (typeof r === "string") throw new Error(r);
      const base = await saveReport(dir, r, context, new Date());
      expect(await readdir(dir)).toEqual([`${base}.json`]);
    });
  });
});
