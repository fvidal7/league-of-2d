import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// Versão do jogo (package.json do cliente), mostrada no selo "beta" do menu.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as { version: string };

export default defineConfig({
  define: {
    __GAME_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    port: 5173,
    strictPort: true,
    // Escuta na rede local também, para amigos na mesma Wi-Fi abrirem pelo IP desta máquina.
    // O cliente descobre o servidor do jogo pelo mesmo host que abriu a página.
    host: true,
  },
  build: {
    // O Phaser sozinho passa de 1 MB; o aviso padrão de 500 kB não ajuda aqui.
    chunkSizeWarningLimit: 2000,
  },
});
