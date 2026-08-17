import type { Player, Position, ScoringConfig } from "./types";

export interface StatLine {
  minutes: number;
  goals?: number;
  assists?: number;
  cleanSheets?: number;
  goalsConceded?: number;
  saves?: number;
  penaltySaves?: number;
  tackles?: number;
  interceptions?: number;
  ownGoals?: number;
  yellowCards?: number;
  redCards?: number;
  penaltiesMissed?: number;
}

export function calculateScore(position: Position, stats: StatLine, scoring: ScoringConfig): number {
  const all = scoring.categories.ALL;
  const positionRules = scoring.categories[position];
  const appearance = stats.minutes >= 60 ? all.appearance60Plus : stats.minutes > 0 ? all.appearanceUnder60 : 0;
  return appearance
    + (stats.goals ?? 0) * (positionRules.goal ?? 0)
    + (stats.assists ?? 0) * (positionRules.assist ?? 0)
    + (stats.cleanSheets ?? 0) * (positionRules.cleanSheet ?? 0)
    + (stats.goalsConceded ?? 0) * (positionRules.goalConceded ?? 0)
    + (stats.saves ?? 0) * (positionRules.save ?? 0)
    + (stats.penaltySaves ?? 0) * (positionRules.penaltySave ?? 0)
    + (stats.tackles ?? 0) * (positionRules.tackle ?? 0)
    + (stats.interceptions ?? 0) * (positionRules.interception ?? 0)
    + (stats.ownGoals ?? 0) * all.ownGoal
    + (stats.yellowCards ?? 0) * all.yellowCard
    + (stats.redCards ?? 0) * all.redCard
    + (stats.penaltiesMissed ?? 0) * all.penaltyMiss;
}

export interface ScoringEngine {
  calculatePlayerValue(player: Player, context?: unknown): number;
  calculateProjectedWeeklyScore(player: Player, fixtureContext?: unknown): number;
  explainRecommendation(player: Player, alternatives: Player[]): string;
}

export class LocalScoringEngine implements ScoringEngine {
  calculatePlayerValue(player: Player): number {
    return player.projectedPoints ?? 0;
  }

  calculateProjectedWeeklyScore(player: Player): number {
    return (player.projectedPoints ?? 0) / 38;
  }

  explainRecommendation(player: Player, alternatives: Player[]): string {
    return `${player.name} ranks above ${alternatives.length} available alternative${alternatives.length === 1 ? "" : "s"} under the active custom scoring model.`;
  }
}
