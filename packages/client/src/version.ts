// Versão do jogo, posta pelo Vite (`define` em vite.config.ts) a partir do package.json do cliente.
declare const __GAME_VERSION__: string | undefined;

export const GAME_VERSION: string = typeof __GAME_VERSION__ === "string" ? __GAME_VERSION__ : "dev";
