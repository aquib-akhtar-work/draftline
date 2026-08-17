import { z } from "zod";
import type { DraftPick, League, Player, Position } from "@/domain/types";

const positionSchema = z.string().transform((value, context): Position => {
  const normalized = value.toUpperCase();
  const aliases: Record<string, Position> = {
    G: "GK", GK: "GK", GOALKEEPER: "GK",
    D: "DEF", DEF: "DEF", DEFENDER: "DEF",
    M: "MID", MID: "MID", MIDFIELDER: "MID",
    F: "FWD", FW: "FWD", FWD: "FWD", FORWARD: "FWD",
  };
  if (!aliases[normalized]) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: `Unknown position: ${value}` });
    return z.NEVER;
  }
  return aliases[normalized];
});

const rawLeagueSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  sport: z.string().optional().default("EPL"),
  managerCount: z.number().int().positive().optional(),
  teamCount: z.number().int().positive().optional(),
  rounds: z.number().int().positive().optional().default(15),
});

export function normalizeLeague(input: unknown): League {
  const raw = rawLeagueSchema.parse(input);
  return {
    id: raw.id,
    name: raw.name,
    sport: "EPL",
    managerCount: raw.managerCount ?? raw.teamCount ?? 9,
    rounds: raw.rounds,
    scoringSource: "league-loom",
  };
}

const rawPlayerSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  name: z.string(),
  position: positionSchema,
  club: z.string().optional().default("—"),
  status: z.string().optional().default("available"),
  projectedPoints: z.number().optional(),
});

export function normalizePlayer(input: unknown): Player {
  const raw = rawPlayerSchema.parse(input);
  const status = raw.status.toLowerCase();
  return {
    id: raw.id,
    name: raw.name,
    position: raw.position,
    club: raw.club,
    availability: status.includes("draft") ? "drafted" : status.includes("roster") || status.includes("owned") ? "rostered" : status.includes("uncertain") ? "uncertain" : "available",
    projectedPoints: raw.projectedPoints,
  };
}

const rawPickSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  overall: z.number().int().positive(),
  round: z.number().int().positive(),
  managerId: z.union([z.string(), z.number()]).transform(String),
  playerId: z.union([z.string(), z.number()]).transform(String),
  playerName: z.string(),
  position: positionSchema,
  recordedAt: z.string().optional(),
});

export function normalizeDraftPick(input: unknown): DraftPick {
  const raw = rawPickSchema.parse(input);
  return {
    ...raw,
    id: raw.id ? String(raw.id) : `${raw.managerId}:${raw.overall}:${raw.playerId}`,
    source: "provider",
    recordedAt: raw.recordedAt ?? new Date().toISOString(),
  };
}
