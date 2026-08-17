import { z } from "zod";

export const aiPickSchema = z.object({
  playerId: z.string(),
  playerName: z.string(),
  position: z.enum(["GK", "DEF", "MID", "FWD"]),
  club: z.string(),
  rationale: z.string(),
  squadImpact: z.string(),
  confidence: z.enum(["high", "medium", "low"]),
});

export const aiRecommendationSchema = z.object({
  primary: aiPickSchema,
  fallbacks: z.array(aiPickSchema).min(1).max(3),
  overallAnalysis: z.string(),
  newsSummary: z.string(),
  risks: z.array(z.string()).max(6),
  sources: z.array(z.object({ title: z.string(), url: z.string().url() })).max(10),
});

export type AiRecommendationBody = z.infer<typeof aiRecommendationSchema>;

export interface AiRecommendationResult extends AiRecommendationBody {
  mode: "live" | "test";
  model: string;
  generatedAt: string;
  dataTimestamp: string;
  simulatedPick?: number;
}

export const AI_RECOMMENDATION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["primary", "fallbacks", "overallAnalysis", "newsSummary", "risks", "sources"],
  properties: {
    primary: { $ref: "#/$defs/pick" },
    fallbacks: { type: "array", minItems: 1, maxItems: 3, items: { $ref: "#/$defs/pick" } },
    overallAnalysis: { type: "string" },
    newsSummary: { type: "string" },
    risks: { type: "array", maxItems: 6, items: { type: "string" } },
    sources: {
      type: "array", maxItems: 10,
      items: { type: "object", additionalProperties: false, required: ["title", "url"], properties: { title: { type: "string" }, url: { type: "string" } } },
    },
  },
  $defs: {
    pick: {
      type: "object",
      additionalProperties: false,
      required: ["playerId", "playerName", "position", "club", "rationale", "squadImpact", "confidence"],
      properties: {
        playerId: { type: "string" }, playerName: { type: "string" },
        position: { type: "string", enum: ["GK", "DEF", "MID", "FWD"] }, club: { type: "string" },
        rationale: { type: "string" }, squadImpact: { type: "string" },
        confidence: { type: "string", enum: ["high", "medium", "low"] },
      },
    },
  },
} as const;
