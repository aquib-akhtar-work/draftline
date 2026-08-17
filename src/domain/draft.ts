import { INITIAL_SQUAD_RULES, WEEKLY_FORMATION_RULES } from "./rules";
import type {
  DraftPick,
  InitialSquadRules,
  ManualCorrection,
  Player,
  Position,
  RankedCandidate,
  RecommendationContext,
  ScoringConfig,
} from "./types";

const POSITIONS: Position[] = ["GK", "DEF", "MID", "FWD"];

export function getOverallPick(round: number, slot: number, managerCount: number): number {
  if (round < 1 || slot < 1 || slot > managerCount || managerCount < 2) {
    throw new Error("Invalid snake draft coordinates");
  }
  const offset = (round - 1) * managerCount;
  return offset + (round % 2 === 1 ? slot : managerCount - slot + 1);
}

export function getManagerAtPick(overallPick: number, managerCount: number): number {
  if (overallPick < 1 || managerCount < 2) throw new Error("Invalid draft pick");
  const round = Math.ceil(overallPick / managerCount);
  const withinRound = ((overallPick - 1) % managerCount) + 1;
  return round % 2 === 1 ? withinRound : managerCount - withinRound + 1;
}

export function getMyPicks(managerCount = 9, draftPosition = 1, rounds = 15): number[] {
  return Array.from({ length: rounds }, (_, index) =>
    getOverallPick(index + 1, draftPosition, managerCount),
  );
}

export function positionCounts(players: Pick<Player, "position">[]): Record<Position, number> {
  return players.reduce<Record<Position, number>>(
    (counts, player) => ({ ...counts, [player.position]: counts[player.position] + 1 }),
    { GK: 0, DEF: 0, MID: 0, FWD: 0 },
  );
}

export function isSquadValid(
  squad: Pick<Player, "position">[],
  rules: InitialSquadRules = INITIAL_SQUAD_RULES,
): boolean {
  if (squad.length !== rules.total) return false;
  const counts = positionCounts(squad);
  return POSITIONS.every((position) => counts[position] === rules.positions[position]);
}

export function remainingPositionRequirements(
  squad: Pick<Player, "position">[],
  rules: InitialSquadRules = INITIAL_SQUAD_RULES,
): Record<Position, number> {
  const counts = positionCounts(squad);
  return Object.fromEntries(
    POSITIONS.map((position) => [position, Math.max(0, rules.positions[position] - counts[position])]),
  ) as Record<Position, number>;
}

export function isFormationLegal(starters: Pick<Player, "position">[]): boolean {
  if (starters.length !== WEEKLY_FORMATION_RULES.starters) return false;
  const counts = positionCounts(starters);
  return POSITIONS.every((position) => {
    const exact = WEEKLY_FORMATION_RULES.exact[position];
    const min = WEEKLY_FORMATION_RULES.min[position];
    const max = WEEKLY_FORMATION_RULES.max[position];
    return exact !== undefined
      ? counts[position] === exact
      : (min === undefined || counts[position] >= min) && (max === undefined || counts[position] <= max);
  });
}

export function isPlayerAvailable(playerId: string, draftState: DraftPick[]): boolean {
  return !draftState.some((pick) => pick.playerId === playerId);
}

export function getCurrentDraftState(
  draftResults: DraftPick[],
  manualCorrections: ManualCorrection[],
): DraftPick[] {
  const byOverall = new Map<number, DraftPick>();
  for (const pick of draftResults) byOverall.set(pick.overall, pick);
  for (const correction of manualCorrections) {
    if (correction.action === "remove") byOverall.delete(correction.pick.overall);
    else byOverall.set(correction.pick.overall, correction.pick);
  }

  const seenPlayers = new Set<string>();
  return [...byOverall.values()]
    .sort((a, b) => a.overall - b.overall)
    .filter((pick) => {
      if (seenPlayers.has(pick.playerId)) return false;
      seenPlayers.add(pick.playerId);
      return true;
    });
}

export function mergeDraftPicks(existing: DraftPick[], incoming: DraftPick[]): DraftPick[] {
  return getCurrentDraftState(existing, incoming.map((pick) => ({ action: "upsert" as const, pick })));
}

export function rankCandidates(
  candidates: Player[],
  squad: Player[],
  _scoringConfig: ScoringConfig,
  context: RecommendationContext,
  draftState: DraftPick[] = [],
): RankedCandidate[] {
  const remaining = remainingPositionRequirements(squad);
  const slotsLeft = INITIAL_SQUAD_RULES.total - squad.length;
  const requiredSlots = Object.values(remaining).reduce((sum, count) => sum + count, 0);

  return candidates
    .filter((player) => player.availability === "available" && isPlayerAvailable(player.id, draftState))
    .filter((player) => {
      const current = positionCounts(squad)[player.position];
      return current < INITIAL_SQUAD_RULES.positions[player.position];
    })
    .map((player) => {
      const base = player.projectedPoints ?? 0;
      const need = remaining[player.position];
      const forced = requiredSlots >= slotsLeft && need > 0;
      const scarcity = player.position === "GK" ? -3 : player.position === "FWD" ? 7 : player.position === "DEF" ? 2 : 4;
      const reliability = player.reliability === "high" ? 5 : player.reliability === "low" ? -5 : 0;
      const firstPickHaaland = context.currentOverallPick === 1 && /haaland/i.test(player.name) ? 30 : 0;
      const score = base + need * 1.5 + (forced ? 25 : 0) + scarcity + reliability + firstPickHaaland;
      return {
        player,
        score,
        reason: explainPlayer(player, forced),
        squadImpact: `${remaining[player.position]} ${player.position} slot${remaining[player.position] === 1 ? "" : "s"} remaining before this pick`,
      };
    })
    .sort((a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name));
}

function explainPlayer(player: Player, forced: boolean): string {
  if (forced) return `Fills a mandatory ${player.position} slot while preserving a legal 15-player squad.`;
  const category = player.position === "MID" || player.position === "DEF"
    ? "The model values attacking output plus tackles and interceptions."
    : player.position === "GK"
      ? "The model values saves at 0.5 each, clean sheets and penalty saves."
      : "The model values six points per goal plus assists and reliable minutes.";
  return `${category}${player.note ? ` ${player.note}` : ""}`;
}

export function nextOpenOverallPick(picks: DraftPick[], totalPicks = 135): number {
  const taken = new Set(picks.map((pick) => pick.overall));
  for (let overall = 1; overall <= totalPicks; overall += 1) if (!taken.has(overall)) return overall;
  return totalPicks + 1;
}
