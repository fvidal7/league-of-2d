// Os mapas do jogo e o que cada partida precisa saber deles (pontos de nascimento, lanes, loja).
// A sala escolhe o mapa ao começar a partida (`MatchState.mapId`); servidor e cliente leem tudo daqui.

import laneJson from "../../maps/lane.json" with { type: "json" };
import twoLanesJson from "../../maps/twolanes.json" with { type: "json" };
import arenaJson from "../../maps/arena.json" with { type: "json" };
import gemsJson from "../../maps/gems.json" with { type: "json" };
import type { Vec2 } from "../math";
import type { GameMode, Team } from "../protocol";
import { getObjectLayer, getProperty, type TiledMap } from "./tiled";

/**
 * "lane1": 1 lane (1v1 e 2v2). "lane2": 2 lanes (3v3 e 4v4). "arena": modos arena e zona (qualquer
 * formato). "gemas": modo gemas (a arena sem o arbusto do meio, com a mina).
 */
export const MAP_IDS = ["lane1", "lane2", "arena", "gemas"] as const;
export type MapId = (typeof MAP_IDS)[number];

/** Mapa usado quando a sala ainda não escolheu (lobby) e nos testes. */
export const DEFAULT_MAP_ID: MapId = "lane1";

export interface MapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Caminho dos minions de uma lane, da base azul até a vermelha (os vermelhos percorrem ao contrário). */
export interface MapLane {
  /** "mid" no mapa de 1 lane; "top" e "bot" no de 2. */
  id: string;
  points: Vec2[];
}

export interface GameMap {
  id: MapId;
  /** Mapa do modo arena: sem lanes (nem minions), sem loja e sem retorno à base. */
  arena: boolean;
  tiled: TiledMap;
  widthPx: number;
  heightPx: number;
  lanes: MapLane[];
  spawns: Record<Team, Vec2>;
  /** Retângulo da base de cada time (onde fica a loja). */
  shops: Record<Team, MapRect>;
  /** Centro das zonas de dominação (modo zona; só o mapa da arena tem). */
  zones: Vec2[];
  /** Mina de gemas (modo gemas; só o mapa de gemas tem). */
  gemMine?: Vec2;
}

export function isMapId(v: unknown): v is MapId {
  return typeof v === "string" && (MAP_IDS as readonly string[]).includes(v);
}

const TEAMS: readonly Team[] = ["blue", "red"];

function teamObject(map: TiledMap, type: string, team: Team) {
  const obj = getObjectLayer(map, "objects").objects.find((o) => o.type === type && getProperty(o, "team") === team);
  if (!obj) throw new Error(`Mapa sem objeto "${type}" do time ${team}`);
  return obj;
}

function lanesOf(map: TiledMap): MapLane[] {
  const lanes = getObjectLayer(map, "objects")
    .objects.filter((o) => o.type === "lane" && o.polyline && o.polyline.length >= 2)
    .map((o) => ({
      id: String(getProperty(o, "lane") ?? o.name.replace(/^lane_/, "")),
      points: o.polyline!.map((p) => ({ x: o.x + p.x, y: o.y + p.y })),
    }));
  return lanes;
}

function buildMap(id: MapId, tiled: TiledMap): GameMap {
  const spawns = {} as Record<Team, Vec2>;
  const shops = {} as Record<Team, MapRect>;
  for (const team of TEAMS) {
    const spawn = teamObject(tiled, "spawn", team);
    spawns[team] = { x: spawn.x, y: spawn.y };
    const shop = teamObject(tiled, "shop", team);
    shops[team] = { x: shop.x, y: shop.y, width: shop.width, height: shop.height };
  }
  const arena = id === "arena" || id === "gemas";
  const objects = getObjectLayer(tiled, "objects").objects;
  const mine = objects.find((o) => o.type === "gemMine");
  const lanes = lanesOf(tiled);
  if (!arena && lanes.length === 0) throw new Error(`Mapa ${id} sem a polyline de nenhuma lane`);
  return {
    id,
    arena,
    tiled,
    widthPx: tiled.width * tiled.tilewidth,
    heightPx: tiled.height * tiled.tileheight,
    lanes,
    spawns,
    shops,
    zones: objects.filter((o) => o.type === "zone").map((o) => ({ x: o.x, y: o.y })),
    gemMine: mine ? { x: mine.x, y: mine.y } : undefined,
  };
}

export const MAPS: Record<MapId, GameMap> = {
  lane1: buildMap("lane1", laneJson as unknown as TiledMap),
  lane2: buildMap("lane2", twoLanesJson as unknown as TiledMap),
  arena: buildMap("arena", arenaJson as unknown as TiledMap),
  gemas: buildMap("gemas", gemsJson as unknown as TiledMap),
};

/** Mapa de cada formato: 1v1 e 2v2 na lane única; 3v3 e 4v4 nas 2 lanes. */
export function mapForTeamSize(teamSize: number): MapId {
  return teamSize >= 3 ? "lane2" : "lane1";
}

/** Mapa da partida: a arena nos modos arena e zona, o de gemas no modo gemas; no MOBA, o do formato. */
export function mapForMatch(mode: GameMode | string, teamSize: number): MapId {
  if (mode === "gemas") return "gemas";
  return mode === "arena" || mode === "zona" ? "arena" : mapForTeamSize(teamSize);
}

/** Nome curto do mapa para o lobby. */
export const MAP_LABEL: Record<MapId, string> = { lane1: "1 lane", lane2: "2 lanes", arena: "arena", gemas: "arena" };

/** Escolha de lane no lobby para jogar na selva (os bots não contam com ele nas lanes). */
export const JUNGLE_PICK = "jungle";

/** Escolhas de lane do lobby nesse mapa: cada lane, a selva e "" (tanto faz). */
export function lanePicks(map: GameMap): string[] {
  if (map.arena) return [""];
  return [...map.lanes.map((l) => l.id), JUNGLE_PICK, ""];
}

export function isLanePick(map: GameMap, v: unknown): v is string {
  return typeof v === "string" && lanePicks(map).includes(v);
}

/** O mapa de um id (o padrão se o id for desconhecido, como no lobby). */
export function gameMap(id: string): GameMap {
  return MAPS[isMapId(id) ? id : DEFAULT_MAP_ID];
}

/** Ponto de nascimento do time (cópia: quem recebe pode mexer). */
export function spawnPoint(map: GameMap, team: Team): Vec2 {
  const s = map.spawns[team];
  return { x: s.x, y: s.y };
}

/** A lane de um id (a primeira, se não existir). */
export function mapLane(map: GameMap, id: string): MapLane {
  return map.lanes.find((l) => l.id === id) ?? map.lanes[0]!;
}
