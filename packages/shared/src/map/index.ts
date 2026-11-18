import laneJson from "../../maps/lane.json" with { type: "json" };
import type { Team } from "../protocol";
import { getObjectLayer, getProperty, type TiledMap } from "./tiled";

export * from "./tiled";
export * from "./tiles";
export * from "./collision";
export * from "./bushes";
/** Layout do gerador (posições de torres, arbustos...), útil em testes. */
export { LAYOUT, mirrorCol } from "./generateLaneMap";

/** Mapa da partida (gerado por `pnpm gen:map`, editável no Tiled). */
export const laneMap = laneJson as unknown as TiledMap;

/** Ponta azul (início) e ponta vermelha (fim) do caminho dos minions. */
export function getLane(map: TiledMap): { blue: { x: number; y: number }; red: { x: number; y: number } } {
  const lane = getObjectLayer(map, "objects").objects.find((o) => o.type === "lane" && o.polyline);
  const points = lane?.polyline;
  if (!lane || !points || points.length < 2) throw new Error("Mapa sem a polyline da lane");
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return {
    blue: { x: lane.x + first.x, y: lane.y + first.y },
    red: { x: lane.x + last.x, y: lane.y + last.y },
  };
}

export function getSpawnPoint(map: TiledMap, team: Team): { x: number; y: number } {
  const spawn = getObjectLayer(map, "objects").objects.find(
    (o) => o.type === "spawn" && getProperty(o, "team") === team,
  );
  if (!spawn) throw new Error(`Mapa sem ponto de spawn do time ${team}`);
  return { x: spawn.x, y: spawn.y };
}
