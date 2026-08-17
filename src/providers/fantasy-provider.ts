import type { DraftPick, League, Manager, Player } from "@/domain/types";

export interface ProviderSnapshot {
  league: League;
  managers: Manager[];
  players: Player[];
  picks: DraftPick[];
  syncedAt: string;
  stale: boolean;
  source: string;
}

export interface FantasyProvider {
  getLeagueInfo(): Promise<League>;
  getDraftResults(): Promise<DraftPick[]>;
  getRosters(): Promise<unknown[]>;
  getAvailablePlayers(): Promise<Player[]>;
  getPlayerData(ids: string[]): Promise<Player[]>;
  getStandings(): Promise<unknown[]>;
  getMatchups(period: number): Promise<unknown[]>;
}
