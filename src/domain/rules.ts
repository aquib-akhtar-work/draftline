import type { FormationRules, InitialSquadRules, ScoringConfig } from "./types";

export const INITIAL_SQUAD_RULES: InitialSquadRules = {
  total: 15,
  positions: { GK: 2, DEF: 5, MID: 5, FWD: 3 },
};

export const WEEKLY_FORMATION_RULES: FormationRules = {
  starters: 11,
  exact: { GK: 1 },
  min: { DEF: 3, MID: 2, FWD: 1 },
  max: { DEF: 5, MID: 5, FWD: 3 },
};

export const LOCAL_SCORING: ScoringConfig = {
  source: "local-league-rules",
  label: "THE LEAGUE.md · custom scoring",
  categories: {
    ALL: {
      appearanceUnder60: 1,
      appearance60Plus: 2,
      ownGoal: -2,
      yellowCard: -1,
      redCard: -3,
      penaltyMiss: -2,
    },
    GK: { cleanSheet: 5, save: 0.5, penaltySave: 6, goalConceded: -0.5, goal: 6, assist: 3 },
    DEF: { cleanSheet: 4, goalConceded: -0.5, goal: 6, assist: 3, tackle: 0.5, interception: 0.5 },
    MID: { cleanSheet: 1, goal: 5, assist: 4, tackle: 0.5, interception: 0.5 },
    FWD: { goal: 6, assist: 3 },
  },
};
