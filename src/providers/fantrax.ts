import { z } from "zod";
import type { DraftPick, League, Manager, Player, Position } from "@/domain/types";

const BASE_URL = "https://www.fantrax.com/fxea/general";

export interface FantraxLeagueSummary {
  id: string;
  name: string;
  sport: string;
  ownedTeamIds: string[];
  ownedTeamNames: string[];
}

export interface PlannedDraftPick {
  overall: number;
  round: number;
  teamId: string;
  teamName: string;
}

export interface FantraxSnapshot {
  league: League;
  managers: Manager[];
  players: Player[];
  picks: DraftPick[];
  draftOrder: PlannedDraftPick[];
  myTeamId?: string;
  syncedAt: string;
  source: "Fantrax REST API";
  warnings: string[];
}

type JsonRecord = Record<string, unknown>;

export class FantraxClient {
  constructor(private readonly userSecretId?: string) {}

  async getLeagues(): Promise<FantraxLeagueSummary[]> {
    if (!this.userSecretId) throw new Error("A Fantrax Secret ID is required to list leagues.");
    return normalizeLeagueList(await this.request("getLeagues", { userSecretId: this.userSecretId }, "body"));
  }

  async getSnapshot(leagueId: string, ownedTeamIds: string[] = []): Promise<FantraxSnapshot> {
    const [leagueRaw, draftOrderRaw, draftResultsRaw, playerReferenceRaw] = await Promise.all([
      this.request("getLeagueInfo", { leagueId }),
      this.request("getDraftPicks", { leagueId }),
      this.request("getDraftResults", { leagueId }),
      this.request("getPlayerIds", { sport: "EPL" }),
    ]);
    return normalizeSnapshot(leagueId, leagueRaw, draftOrderRaw, draftResultsRaw, ownedTeamIds, playerReferenceRaw);
  }

  async getTeamRosters(leagueId: string, period?: number): Promise<unknown> {
    return this.request("getTeamRosters", { leagueId, ...(period ? { period } : {}) });
  }

  async getStandings(leagueId: string): Promise<unknown> {
    return this.request("getStandings", { leagueId });
  }

  async getMatchups(leagueId: string): Promise<unknown> {
    return this.request("getMatchupScores", { leagueId });
  }

  private async request(endpoint: string, parameters: JsonRecord, placement: "query" | "body" = "query"): Promise<unknown> {
    const started = Date.now();
    const correlationId = crypto.randomUUID();
    const url = new URL(`${BASE_URL}/${endpoint}`);
    if (placement === "query") for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, String(value));
    const response = await fetch(url, {
      method: placement === "body" ? "POST" : "GET",
      headers: { accept: "application/json", ...(placement === "body" ? { "content-type": "application/json" } : {}) },
      ...(placement === "body" ? { body: JSON.stringify(parameters) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    console.info("fantrax_request", { endpoint, durationMs: Date.now() - started, status: response.status, correlationId });
    if (!response.ok) throw new Error(`Fantrax ${endpoint} failed (${response.status}).`);
    const data: unknown = await response.json();
    const apiError = extractFantraxError(data);
    if (apiError) throw new Error(apiError);
    return data;
  }
}

export function normalizeLeagueList(input: unknown): FantraxLeagueSummary[] {
  const rows = findObjectArray(input, ["leagues", "fantasyLeagues", "items", "leagueInfo"]);
  return rows.map((row, index) => {
    const teams = findObjectArray(row, ["teams", "ownedTeams", "teamInfo"]);
    return {
      id: stringField(row, ["leagueId", "id", "leagueID"], `league-${index + 1}`),
      name: stringField(row, ["leagueName", "name"], `Fantrax League ${index + 1}`),
      sport: stringField(row, ["sport", "sportId", "sportCode"], "EPL"),
      ownedTeamIds: teams.length
        ? teams.map((team) => stringField(team, ["teamId", "id", "fantasyTeamId"], "")).filter(Boolean)
        : [stringField(row, ["teamId", "fantasyTeamId"], "")].filter(Boolean),
      ownedTeamNames: teams.length
        ? teams.map((team) => stringField(team, ["teamName", "name"], "")).filter(Boolean)
        : [stringField(row, ["teamName"], "")].filter(Boolean),
    };
  }).filter((league) => league.id.length > 0);
}

export function normalizeSnapshot(
  leagueId: string,
  leagueInput: unknown,
  draftOrderInput: unknown,
  draftResultsInput: unknown,
  ownedTeamIds: string[] = [],
  playerReferenceInput?: unknown,
): FantraxSnapshot {
  const root = unwrapRecord(leagueInput, ["leagueInfo", "league", "data"]);
  const teamRows = findObjectArray(root, ["teamInfo", "teams", "fantasyTeams", "teamList"]);
  const managers = teamRows.map((team, index): Manager => ({
    id: stringField(team, ["teamId", "id", "fantasyTeamId"], `team-${index + 1}`),
    name: stringField(team, ["ownerName", "managerName", "userName"], stringField(team, ["teamName", "name"], `Manager ${index + 1}`)),
    teamName: stringField(team, ["teamName", "name"], `Team ${index + 1}`),
    draftSlot: numberField(team, ["draftSlot", "draftPosition", "slot"], index + 1),
  }));

  const mappedPlayerRows = objectMapRows(root.playerInfo, "playerId");
  const playerRows = mappedPlayerRows.length ? mappedPlayerRows : findObjectArray(root, ["playerInfo", "players", "playerPool", "allPlayers"]);
  const mappedReferenceRows = objectMapRows(playerReferenceInput, "fantraxId");
  const referenceRows = mappedReferenceRows.length ? mappedReferenceRows : findObjectArray(playerReferenceInput, ["players", "playerInfo", "items"]);
  const referenceById = new Map(referenceRows.map((row) => [stringField(row, ["fantraxId", "playerId", "id"], ""), row]));
  const players = playerRows
    .map((row) => normalizeFantraxPlayer({ ...(referenceById.get(stringField(row, ["playerId", "fantraxId", "id"], "")) ?? {}), ...row }))
    .filter((player): player is Player => player !== null);
  const managerById = new Map(managers.map((manager) => [manager.id, manager]));
  const orderRows = findObjectArray(draftOrderInput, ["currentDraftPicks", "draftPicks", "picks", "items", "draftPickInfo"]);
  const resultRows = findObjectArray(draftResultsInput, ["draftPicks", "draftResults", "results", "picks", "items"]);

  const draftOrder = orderRows.map((row, index): PlannedDraftPick => {
    const overall = numberField(row, ["overallPick", "overall", "pickNumber", "pick"], index + 1);
    const teamId = stringField(row, ["teamId", "fantasyTeamId", "ownerTeamId"], "");
    return {
      overall,
      round: numberField(row, ["round", "roundNumber"], managers.length ? Math.ceil(overall / managers.length) : 1),
      teamId,
      teamName: stringField(row, ["teamName"], managerById.get(teamId)?.teamName ?? "Unknown team"),
    };
  }).sort((a, b) => a.overall - b.overall);

  const playerById = new Map(players.map((player) => [player.id, player]));
  const picks = resultRows.map((row, index): DraftPick | null => {
    const playerId = stringField(row, ["playerId", "id", "fantraxId"], "");
    const player = playerById.get(playerId);
    const overall = numberField(row, ["overallPick", "overall", "pickNumber", "pick"], index + 1);
    const planned = draftOrder.find((pick) => pick.overall === overall);
    const position = normalizePosition(stringField(row, ["position", "pos"], player?.position ?? ""));
    if (!playerId || !position) return null;
    return {
      id: stringField(row, ["draftResultId", "id"], `fantrax:${leagueId}:${overall}:${playerId}`),
      overall,
      round: numberField(row, ["round", "roundNumber"], planned?.round ?? (managers.length ? Math.ceil(overall / managers.length) : 1)),
      managerId: stringField(row, ["teamId", "fantasyTeamId"], planned?.teamId ?? ""),
      playerId,
      playerName: stringField(row, ["playerName", "name"], player?.name ?? "Unknown player"),
      position,
      source: "provider",
      recordedAt: new Date().toISOString(),
    };
  }).filter((pick): pick is DraftPick => pick !== null);

  const managerCount = managers.length;
  const roundsFromOrder = draftOrder.length ? Math.max(...draftOrder.map((pick) => pick.round)) : 0;
  const configuredRounds = numberField(root, ["draftRounds", "numDraftRounds", "rounds"], 0);
  const warnings: string[] = [];
  if (!managerCount) warnings.push("Fantrax returned no teams for this league.");
  if (!players.length) warnings.push("Fantrax returned no player pool. Availability cannot be verified.");
  if (!draftOrder.length) warnings.push("Fantrax has not returned a draft order yet. No order has been assumed.");

  const draftedIds = new Set(picks.map((pick) => pick.playerId));
  const playersWithAvailability = players.map((player) => ({
    ...player,
    availability: draftedIds.has(player.id) ? "drafted" as const : player.availability,
  }));

  return {
    league: {
      id: leagueId,
      name: stringField(root, ["leagueName", "name"], "Fantrax League"),
      sport: "EPL",
      managerCount,
      rounds: roundsFromOrder || configuredRounds,
      scoringSource: "fantrax",
    },
    managers,
    players: playersWithAvailability,
    picks,
    draftOrder,
    myTeamId: ownedTeamIds.find((id) => managerById.has(id)),
    syncedAt: new Date().toISOString(),
    source: "Fantrax REST API",
    warnings,
  };
}

function normalizeFantraxPlayer(row: JsonRecord): Player | null {
  const id = stringField(row, ["playerId", "id", "fantraxId"], "");
  const position = normalizePosition(stringField(row, ["position", "pos", "primaryPosition", "eligiblePos"], ""));
  if (!id || !position) return null;
  const status = stringField(row, ["status", "ownershipStatus", "rosterStatus"], "available").toLowerCase();
  const teamId = stringField(row, ["fantasyTeamId", "ownerTeamId", "rosteredBy"], "");
  const rawProjection = numberField(row, ["projectedPoints", "projectedScore", "fantasyPoints", "fpts"], Number.NaN);
  return {
    id,
    name: stringField(row, ["playerName", "name", "fullName"], "Unknown player"),
    position,
    club: stringField(row, ["team", "proTeam", "teamAbbreviation", "club"], "—"),
    availability: teamId || status.includes("owned") || status.includes("roster") ? "rostered" : status.includes("draft") ? "drafted" : status.includes("uncertain") ? "uncertain" : "available",
    ...(Number.isFinite(rawProjection) ? { projectedPoints: rawProjection } : {}),
    reliability: "medium",
  };
}

function objectMapRows(input: unknown, idField: string): JsonRecord[] {
  if (!isRecord(input)) return [];
  return Object.entries(input)
    .filter((entry): entry is [string, JsonRecord] => isRecord(entry[1]))
    .map(([id, value]) => ({ [idField]: id, ...value }));
}

function findObjectArray(input: unknown, preferredKeys: string[]): JsonRecord[] {
  if (Array.isArray(input)) return input.filter(isRecord);
  if (!isRecord(input)) return [];
  for (const key of preferredKeys) {
    const value = input[key];
    if (Array.isArray(value)) return value.filter(isRecord);
    if (isRecord(value)) {
      const values = Object.values(value).filter(isRecord);
      if (values.length) return values;
    }
  }
  for (const value of Object.values(input)) {
    if (Array.isArray(value) && value.some(isRecord)) return value.filter(isRecord);
    if (isRecord(value)) {
      const nested = findObjectArray(value, preferredKeys);
      if (nested.length) return nested;
    }
  }
  return [];
}

function unwrapRecord(input: unknown, keys: string[]): JsonRecord {
  if (!isRecord(input)) return {};
  for (const key of keys) if (isRecord(input[key])) return input[key] as JsonRecord;
  return input;
}

function stringField(row: JsonRecord, keys: string[], fallback: string): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return fallback;
}

function numberField(row: JsonRecord, keys: string[], fallback: number): number {
  for (const key of keys) {
    const value = row[key];
    const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizePosition(value: string): Position | null {
  const normalized = value.toUpperCase();
  if (["GK", "G", "GOALKEEPER"].includes(normalized)) return "GK";
  if (["DEF", "D", "DEFENDER"].includes(normalized)) return "DEF";
  if (["MID", "M", "MIDFIELDER"].includes(normalized)) return "MID";
  if (["FWD", "F", "FW", "FORWARD"].includes(normalized)) return "FWD";
  return null;
}

function extractFantraxError(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const direct = value.errorMessage ?? value.message;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  if (typeof value.error === "string" && value.error.trim()) return value.error.trim();
  if (isRecord(value.error)) {
    const nested = extractFantraxError(value.error);
    if (nested) return nested;
  }
  return undefined;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const fantraxSecretSchema = z.string().trim().min(8).max(200).regex(/^[A-Za-z0-9_-]+$/, "Use the Secret ID from your Fantrax profile.");
export const fantraxLeagueIdSchema = z.string().trim().min(4).max(200).regex(/^[A-Za-z0-9_-]+$/, "Invalid Fantrax league ID.");
