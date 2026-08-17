import { describe, expect, it } from "vitest";
import { aiRecommendationSchema } from "./types";

const valid = {
  primary: {
    playerId: "player-1",
    playerName: "Player One",
    position: "MID",
    club: "ARS",
    rationale: "Best value under the active scoring.",
    squadImpact: "Adds a first midfielder.",
    confidence: "high",
  },
  fallbacks: [{
    playerId: "player-2",
    playerName: "Player Two",
    position: "FWD",
    club: "MCI",
    rationale: "Strong alternative.",
    squadImpact: "Fills a forward slot.",
    confidence: "medium",
  }],
  overallAnalysis: "The verified pool favours the primary pick.",
  newsSummary: "No material availability concern.",
  risks: ["Role could change."],
  sources: [{ title: "Club update", url: "https://example.com/update" }],
} as const;

describe("AI recommendation contract", () => {
  it("accepts a complete structured recommendation", () => {
    expect(aiRecommendationSchema.parse(valid).primary.playerId).toBe("player-1");
  });

  it("requires at least one fallback", () => {
    expect(aiRecommendationSchema.safeParse({ ...valid, fallbacks: [] }).success).toBe(false);
  });

  it("rejects malformed sources and unsupported positions", () => {
    expect(aiRecommendationSchema.safeParse({
      ...valid,
      primary: { ...valid.primary, position: "WING" },
      sources: [{ title: "Bad source", url: "not-a-url" }],
    }).success).toBe(false);
  });
});
