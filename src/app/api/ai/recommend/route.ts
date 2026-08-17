import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { AI_RECOMMENDATION_JSON_SCHEMA, aiRecommendationSchema, type AiRecommendationBody, type AiRecommendationResult } from "@/ai/types";
import { mergeDraftPicks, nextOpenOverallPick, rankCandidates } from "@/domain/draft";
import { INITIAL_SQUAD_RULES, LOCAL_SCORING } from "@/domain/rules";
import type { DraftPick, Player } from "@/domain/types";
import { FantraxClient } from "@/providers/fantrax";
import { FantraxSessionStore } from "@/server/fantrax-session-store";
import { OpenAIConnectionStore, OPENAI_MODEL } from "@/server/openai-connection-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const COOKIE_NAME = "draftline_fantrax_session";
const pickSchema = z.object({
  id: z.string(), overall: z.number().int().positive(), round: z.number().int().positive(), managerId: z.string(),
  playerId: z.string(), playerName: z.string(), position: z.enum(["GK", "DEF", "MID", "FWD"]),
  source: z.enum(["provider", "manual"]), recordedAt: z.string(),
});
const requestSchema = z.object({ testMode: z.boolean().default(false), manualPicks: z.array(pickSchema).max(1000).default([]) });

export async function POST(request: Request) {
  try {
    const ownerSessionId = (await cookies()).get(COOKIE_NAME)?.value;
    if (!ownerSessionId) throw new RequestError("Connect Fantrax before asking AI.", 401);
    const fantraxSession = new FantraxSessionStore().get(ownerSessionId);
    if (!fantraxSession?.selectedLeagueId) throw new RequestError("Select a Fantrax league before asking AI.", 400);
    const { testMode, manualPicks } = requestSchema.parse(await request.json());

    const fantrax = new FantraxClient(fantraxSession.userSecretId);
    const accountLeagues = await fantrax.getLeagues();
    const selected = accountLeagues.find((league) => league.id === fantraxSession.selectedLeagueId);
    const snapshot = await fantrax.getSnapshot(fantraxSession.selectedLeagueId, selected?.ownedTeamIds);
    const picks = mergeDraftPicks(snapshot.picks, manualPicks);
    const totalPicks = snapshot.draftOrder.at(-1)?.overall ?? 0;
    const liveOverall = nextOpenOverallPick(picks, totalPicks);
    const livePlan = snapshot.draftOrder.find((pick) => pick.overall === liveOverall);
    const targetPlan = testMode && livePlan?.teamId !== snapshot.myTeamId
      ? snapshot.draftOrder.find((pick) => pick.overall >= liveOverall && pick.teamId === snapshot.myTeamId)
      : livePlan;
    if (!targetPlan) throw new RequestError("No future pick was found for your team.", 409);
    if (!testMode && targetPlan.teamId !== snapshot.myTeamId) throw new RequestError("Ask AI is enabled only when your team is on the clock. Use test mode to rehearse.", 409);

    const draftedIds = new Set(picks.map((pick) => pick.playerId));
    const available = snapshot.players.filter((player) => player.availability === "available" && !draftedIds.has(player.id));
    const mySquad = snapshot.players.filter((player) => picks.some((pick) => pick.managerId === snapshot.myTeamId && pick.playerId === player.id));
    if (!available.length) throw new RequestError("Fantrax returned no verified available players.", 409);

    const result = testMode
      ? createTestResult(available, mySquad, picks, targetPlan.overall, snapshot.syncedAt, snapshot.league.managerCount, snapshot.league.rounds)
      : await createLiveResult(ownerSessionId, available, mySquad, picks, snapshot, targetPlan.overall);
    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof RequestError ? error.status
      : error instanceof OpenAI.APIConnectionTimeoutError ? 504
      : error instanceof z.ZodError ? 400
      : 500;
    return NextResponse.json({ error: friendlyError(error) }, { status });
  }
}

function createTestResult(available: Player[], mySquad: Player[], picks: DraftPick[], overall: number, dataTimestamp: string, managers: number, rounds: number): AiRecommendationResult {
  const ranked = rankCandidates(available, mySquad, LOCAL_SCORING, {
    currentOverallPick: overall, managers, rounds, dataTimestamp, source: "Fantrax + deterministic test mode",
  }, picks).slice(0, 4);
  if (ranked.length < 2) throw new RequestError("Not enough eligible players to produce test recommendations.", 409);
  const toPick = (candidate: typeof ranked[number]) => ({
    playerId: candidate.player.id, playerName: candidate.player.name, position: candidate.player.position,
    club: candidate.player.club, rationale: candidate.reason, squadImpact: candidate.squadImpact, confidence: "medium" as const,
  });
  return {
    primary: toPick(ranked[0]), fallbacks: ranked.slice(1).map(toPick),
    overallAnalysis: "Test mode completed the live Fantrax context and recommendation pipeline without calling OpenAI.",
    newsSummary: "Web research is disabled in test mode, so no current news claims are included.",
    risks: ["This is a deterministic rehearsal result, not a live AI opinion."], sources: [],
    mode: "test", model: "deterministic-test", generatedAt: new Date().toISOString(), dataTimestamp, simulatedPick: overall,
  };
}

async function createLiveResult(
  ownerSessionId: string,
  available: Player[],
  mySquad: Player[],
  picks: DraftPick[],
  snapshot: Awaited<ReturnType<FantraxClient["getSnapshot"]>>,
  overall: number,
): Promise<AiRecommendationResult> {
  const connectionStore = new OpenAIConnectionStore();
  const connection = connectionStore.get(ownerSessionId);
  if (!connection) throw new RequestError("Connect the OpenAI API in setup before asking Sol.", 401);
  const candidateShortlist = createCandidateShortlist(available, mySquad, picks, overall, snapshot);
  const context = {
    generatedForDate: new Date().toISOString(),
    league: snapshot.league,
    initialSquadRules: INITIAL_SQUAD_RULES,
    activeScoring: LOCAL_SCORING,
    currentOverallPick: overall,
    myTeamId: snapshot.myTeamId,
    mySquad: mySquad.map(compactPlayer),
    completedPicks: picks.map((pick) => ({ overall: pick.overall, round: pick.round, teamId: pick.managerId, playerId: pick.playerId, playerName: pick.playerName, position: pick.position })),
    remainingDraftOrder: snapshot.draftOrder.filter((pick) => pick.overall >= overall),
    verifiedAvailablePlayerCount: available.length,
    candidatePolicy: "The server ranked every verified available Fantrax player using the active league scoring, then supplied the top 30 at each position. Every supplied candidate is currently available.",
    verifiedAvailableCandidates: candidateShortlist.map(compactPlayer),
    fantraxSyncedAt: snapshot.syncedAt,
  };
  const client = new OpenAI({ apiKey: connection.apiKey, timeout: 75_000, maxRetries: 0 });
  const response = await client.responses.create({
    model: OPENAI_MODEL,
    instructions: `You are an expert Premier League draft analyst making one time-sensitive recommendation. Use only player IDs from verifiedAvailableCandidates. Respect the exact custom scoring and squad rules supplied; never assume standard FPL scoring. Focus web research on the strongest few candidates, checking current expected minutes, role, injuries, transfers and suspensions. Consider positional scarcity, remaining draft order, squad construction, attacking and defensive actions, and credible rankings. Distinguish confirmed facts from uncertainty. Never recommend a drafted, rostered, or absent player. Give one primary and 1-3 distinct fallbacks. Cite the most useful current sources by URL. Be decisive and concise.`,
    input: JSON.stringify(context),
    tools: [{ type: "web_search", search_context_size: "medium" }],
    include: ["web_search_call.action.sources"],
    reasoning: { effort: "low" },
    text: { format: { type: "json_schema", name: "draft_pick_recommendation", strict: true, schema: AI_RECOMMENDATION_JSON_SCHEMA }, verbosity: "low" },
    max_output_tokens: 2200,
    store: false,
  });
  if (!response.output_text) throw new RequestError("Sol completed without returning a recommendation. Please try once more.", 502);
  let decoded: unknown;
  try {
    decoded = JSON.parse(response.output_text);
  } catch {
    throw new RequestError("Sol returned an incomplete recommendation. Please try once more.", 502);
  }
  const parsed = aiRecommendationSchema.parse(decoded) as AiRecommendationBody;
  const canonical = canonicalize(parsed, available);
  connectionStore.touch(ownerSessionId);
  return { ...canonical, mode: "live", model: OPENAI_MODEL, generatedAt: new Date().toISOString(), dataTimestamp: snapshot.syncedAt };
}

function createCandidateShortlist(
  available: Player[],
  mySquad: Player[],
  picks: DraftPick[],
  overall: number,
  snapshot: Awaited<ReturnType<FantraxClient["getSnapshot"]>>,
): Player[] {
  const ranked = rankCandidates(available, mySquad, LOCAL_SCORING, {
    currentOverallPick: overall,
    managers: snapshot.league.managerCount,
    rounds: snapshot.league.rounds,
    dataTimestamp: snapshot.syncedAt,
    source: snapshot.source,
  }, picks);
  const positions = ["GK", "DEF", "MID", "FWD"] as const;
  return positions.flatMap((position) => ranked
    .filter((candidate) => candidate.player.position === position)
    .slice(0, 30)
    .map((candidate) => candidate.player));
}

function canonicalize(result: AiRecommendationBody, available: Player[]): AiRecommendationBody {
  const byId = new Map(available.map((player) => [player.id, player]));
  const ids = [result.primary.playerId, ...result.fallbacks.map((pick) => pick.playerId)];
  if (new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) throw new RequestError("Sol returned an unavailable or duplicate player, so the recommendation was rejected safely.", 502);
  const update = (pick: AiRecommendationBody["primary"]) => {
    const player = byId.get(pick.playerId)!;
    return { ...pick, playerName: player.name, position: player.position, club: player.club };
  };
  return { ...result, primary: update(result.primary), fallbacks: result.fallbacks.map(update) };
}

function compactPlayer(player: Player) {
  return { playerId: player.id, name: player.name, position: player.position, club: player.club, fantraxValue: player.projectedPoints ?? null, note: player.note ?? null };
}

function friendlyError(error: unknown) {
  if (error instanceof OpenAI.APIConnectionTimeoutError) return "Sol took longer than 75 seconds. No recommendation was accepted; please retry.";
  if (error instanceof OpenAI.AuthenticationError) return "The saved OpenAI API key was rejected. Reconnect it in setup.";
  if (error instanceof OpenAI.RateLimitError) return "The OpenAI project has reached its quota or rate limit.";
  if (error instanceof OpenAI.PermissionDeniedError || error instanceof OpenAI.NotFoundError) return `${OPENAI_MODEL} is not available to this API project.`;
  if (error instanceof z.ZodError) return "The request or AI response did not match the required safe schema.";
  return error instanceof Error ? error.message : "AI recommendation failed.";
}

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
