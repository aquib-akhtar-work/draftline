export type Position = "GK" | "DEF" | "MID" | "FWD";
export type Availability = "available" | "drafted" | "rostered" | "uncertain";

export interface UserIdentity {
  managerId: string;
  managerName: string;
  teamName: string;
  draftPosition: number;
}

export interface ProviderConfigMetadata {
  provider: "fantrax" | "demo";
  leagueId?: string;
  sport: "EPL";
  connected: boolean;
  lastSuccessfulSync?: string;
  sourceLabel: string;
}

export interface League {
  id: string;
  name: string;
  sport: "EPL";
  managerCount: number;
  rounds: number;
  scoringSource: "fantrax" | "league-loom" | "local-league-rules";
}

export interface Manager {
  id: string;
  name: string;
  teamName: string;
  draftSlot: number;
}

export interface Player {
  id: string;
  name: string;
  position: Position;
  club: string;
  availability: Availability;
  projectedPoints?: number;
  reliability?: "high" | "medium" | "low";
  note?: string;
}

export interface DraftPick {
  id: string;
  overall: number;
  round: number;
  managerId: string;
  playerId: string;
  playerName: string;
  position: Position;
  source: "provider" | "manual";
  recordedAt: string;
}

export interface ManualCorrection {
  action: "upsert" | "remove";
  pick: DraftPick;
}

export interface DraftSession {
  id: string;
  leagueId: string;
  status: "setup" | "live" | "complete";
  picks: DraftPick[];
  notes: string;
  lastUpdatedAt: string;
}

export interface SquadSnapshot {
  managerId: string;
  playerIds: string[];
  capturedAt: string;
}

export interface InitialSquadRules {
  total: number;
  positions: Record<Position, number>;
}

export interface FormationRules {
  starters: number;
  exact: Partial<Record<Position, number>>;
  min: Partial<Record<Position, number>>;
  max: Partial<Record<Position, number>>;
}

export interface ScoringConfig {
  source: "fantrax" | "league-loom" | "local-league-rules";
  label: string;
  categories: Record<Position | "ALL", Record<string, number>>;
}

export interface RecommendationContext {
  currentOverallPick: number;
  managers: number;
  rounds: number;
  dataTimestamp: string;
  source: string;
}

export interface RankedCandidate {
  player: Player;
  score: number;
  reason: string;
  squadImpact: string;
}

export interface Recommendation {
  primary: RankedCandidate;
  fallbacks: RankedCandidate[];
  generatedAt: string;
  source: string;
}

export interface ExternalCitation {
  label: string;
  url?: string;
  retrievedAt: string;
}

export interface WeeklyFixtureContext {
  gameweek: number;
  opponentByClub: Record<string, string>;
  predictedLineupSource?: ExternalCitation;
}
