import type { DraftPick, League, Manager, Player, Position } from "@/domain/types";
import type { FantasyProvider, ProviderSnapshot } from "./fantasy-provider";

const player = (id: string, name: string, position: Position, club: string, projectedPoints: number, note: string): Player => ({
  id, name, position, club, projectedPoints, note, availability: "available", reliability: "high",
});

export const DEMO_PLAYERS: Player[] = [
  player("haaland", "Erling Haaland", "FWD", "MCI", 272, "Elite goal ceiling; verify live status before drafting."),
  player("salah", "Mohamed Salah", "MID", "LIV", 258, "Premium attacking output in a midfield slot."),
  player("saka", "Bukayo Saka", "MID", "ARS", 236, "High-volume attacking role."),
  player("palmer", "Cole Palmer", "MID", "CHE", 231, "Creative and penalty-taking upside."),
  player("isak", "Alexander Isak", "FWD", "NEW", 225, "Scarce high-ceiling forward profile."),
  player("rice", "Declan Rice", "MID", "ARS", 202, "Tackles and interceptions lift his custom-scoring floor."),
  player("saliba", "William Saliba", "DEF", "ARS", 197, "Clean-sheet strength plus defensive actions."),
  player("van-dijk", "Virgil van Dijk", "DEF", "LIV", 194, "Reliable minutes and defensive scoring routes."),
  player("bruno", "Bruno Fernandes", "MID", "MUN", 192, "Creative volume and set-piece involvement."),
  player("watkins", "Ollie Watkins", "FWD", "AVL", 190, "Goal and assist routes with steady minutes."),
  player("gabriel", "Gabriel", "DEF", "ARS", 188, "Clean sheets and set-piece threat."),
  player("gordon", "Anthony Gordon", "MID", "NEW", 183, "Direct attacking role."),
  player("rodri", "Rodri", "MID", "MCI", 181, "Defensive actions are rewarded by this league."),
  player("gvardiol", "Joško Gvardiol", "DEF", "MCI", 179, "Two-way route to points."),
  player("mbeumo", "Bryan Mbeumo", "FWD", "MUN", 177, "Attacking involvement; club/status is demo-only."),
  player("caicedo", "Moisés Caicedo", "MID", "CHE", 174, "High tackle and interception floor."),
  player("raya", "David Raya", "GK", "ARS", 168, "Clean-sheet route with secure minutes."),
  player("alisson", "Alisson", "GK", "LIV", 164, "Saves and clean-sheet upside."),
  player("porro", "Pedro Porro", "DEF", "TOT", 162, "Attacking defender profile."),
  player("martinez", "Emiliano Martínez", "GK", "AVL", 158, "Save volume and penalty-save upside."),
  player("sample-def", "Illustrative defender", "DEF", "—", 154, "Demo placeholder; replace at first live sync."),
  player("sample-mid", "Illustrative midfielder", "MID", "—", 151, "Demo placeholder; replace at first live sync."),
  player("sample-fwd", "Illustrative forward", "FWD", "—", 149, "Demo placeholder; replace at first live sync."),
  player("sample-gk", "Illustrative goalkeeper", "GK", "—", 144, "Demo placeholder; replace at first live sync."),
];

export const DEMO_MANAGERS: Manager[] = Array.from({ length: 9 }, (_, index) => ({
  id: `manager-${index + 1}`,
  name: index === 0 ? "You" : `Manager ${index + 1}`,
  teamName: index === 0 ? "My XI" : `Team ${index + 1}`,
  draftSlot: index + 1,
}));

export const DEMO_LEAGUE: League = {
  id: "demo-epl-9",
  name: "The League · Draft rehearsal",
  sport: "EPL",
  managerCount: 9,
  rounds: 15,
  scoringSource: "local-league-rules",
};

export class DemoProvider implements FantasyProvider {
  async getLeagueInfo() { return DEMO_LEAGUE; }
  async getDraftResults() { return [] as DraftPick[]; }
  async getRosters() { return []; }
  async getAvailablePlayers() { return DEMO_PLAYERS; }
  async getPlayerData(ids: string[]) { return DEMO_PLAYERS.filter((item) => ids.includes(item.id)); }
  async getStandings() { return []; }
  async getMatchups(_period: number) { return []; }
}

export function getDemoSnapshot(): ProviderSnapshot {
  return {
    league: DEMO_LEAGUE,
    managers: DEMO_MANAGERS,
    players: DEMO_PLAYERS,
    picks: [],
    syncedAt: new Date().toISOString(),
    stale: false,
    source: "Illustrative demo data · not live Fantrax data",
  };
}
