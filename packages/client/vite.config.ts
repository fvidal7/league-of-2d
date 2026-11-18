import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    // O Phaser sozinho passa de 1 MB; o aviso padrão de 500 kB não ajuda aqui.
    chunkSizeWarningLimit: 2000,
  },
});
