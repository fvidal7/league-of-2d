import { defineRoom, defineServer } from "colyseus";
import { DEFAULT_SERVER_PORT, ROOM_NAME } from "@moba/shared";
import { MatchRoom } from "./rooms/MatchRoom";

// SERVER_PORT, e não PORT: ferramentas de dev costumam exportar PORT para o processo do Vite.
const port = Number(process.env.SERVER_PORT ?? DEFAULT_SERVER_PORT);

const server = defineServer({
  rooms: {
    [ROOM_NAME]: defineRoom(MatchRoom),
  },
});

await server.listen(port);
console.log(`Servidor ouvindo em ws://localhost:${port}`);
