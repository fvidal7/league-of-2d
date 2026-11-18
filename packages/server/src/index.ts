import type { IncomingMessage, ServerResponse } from "node:http";
import { defineRoom, defineServer, matchMaker } from "colyseus";
import { DEFAULT_SERVER_PORT, REPORT, ROOM_NAME } from "@moba/shared";
import { REPORTS_DIR, ReportLimiter, handleReport, handleReportPreflight } from "./reports";
import { MatchRoom } from "./rooms/MatchRoom";

// SERVER_PORT, e não PORT: ferramentas de dev costumam exportar PORT para o processo do Vite.
const port = Number(process.env.SERVER_PORT ?? DEFAULT_SERVER_PORT);

const server = defineServer({
  rooms: {
    [ROOM_NAME]: defineRoom(MatchRoom),
  },
  express: (app) => {
    // Relatos de problemas mandados de dentro do jogo (ver reports.ts).
    const limiter = new ReportLimiter();
    app.options(REPORT.path, handleReportPreflight);
    app.post(REPORT.path, (req: IncomingMessage, res: ServerResponse) => {
      void handleReport(req, res, {
        dir: REPORTS_DIR,
        limiter,
        now: () => new Date(),
        context: (roomId, sessionId) => {
          const room = matchMaker.getLocalRoomById(roomId);
          return room instanceof MatchRoom ? room.reportContext(sessionId) : null;
        },
      });
    });
  },
});

await server.listen(port);
console.log(`Servidor ouvindo em ws://localhost:${port}`);
