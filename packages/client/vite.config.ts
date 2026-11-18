import { defineConfig } from "vite";

export default defineConfig({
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
