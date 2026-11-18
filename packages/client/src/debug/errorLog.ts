/**
 * Guarda os últimos erros e avisos do console do navegador para irem junto num relato de problema.
 * Instalado uma vez, no começo de main.ts.
 */
const MAX_ENTRIES = 25;
const MAX_LENGTH = 400;
const entries: string[] = [];

function push(kind: string, parts: unknown[]): void {
  const text = parts
    .map((p) => (p instanceof Error ? `${p.message}\n${p.stack ?? ""}` : typeof p === "string" ? p : safeJson(p)))
    .join(" ")
    .slice(0, MAX_LENGTH);
  entries.push(`${new Date().toISOString().slice(11, 19)} ${kind}: ${text}`);
  if (entries.length > MAX_ENTRIES) entries.shift();
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

let installed = false;

export function installErrorLog(): void {
  if (installed) return;
  installed = true;
  window.addEventListener("error", (e) => push("erro", [e.error ?? e.message]));
  window.addEventListener("unhandledrejection", (e) => push("promessa", [e.reason]));
  const { error, warn } = console;
  console.error = (...args: unknown[]) => {
    push("console.error", args);
    error.apply(console, args);
  };
  console.warn = (...args: unknown[]) => {
    push("console.warn", args);
    warn.apply(console, args);
  };
}

/** Cópia dos últimos erros e avisos (mais antigo primeiro). */
export function recentErrors(): string[] {
  return [...entries];
}
