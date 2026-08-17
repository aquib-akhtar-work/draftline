import { NextResponse } from "next/server";
import { z } from "zod";
import { DraftStore } from "@/server/draft-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const pickSchema = z.object({
  id: z.string(), overall: z.number().int().min(1).max(135), round: z.number().int().min(1).max(15),
  managerId: z.string(), playerId: z.string(), playerName: z.string(),
  position: z.enum(["GK", "DEF", "MID", "FWD"]), source: z.enum(["provider", "manual"]), recordedAt: z.string(),
});

const sessionSchema = z.object({
  teamName: z.string().trim().min(1).max(80), notes: z.string().max(500), picks: z.array(pickSchema).max(135),
}).superRefine((session, context) => {
  if (new Set(session.picks.map((pick) => pick.playerId)).size !== session.picks.length) context.addIssue({ code: z.ZodIssueCode.custom, message: "A player cannot be drafted twice" });
  if (new Set(session.picks.map((pick) => pick.overall)).size !== session.picks.length) context.addIssue({ code: z.ZodIssueCode.custom, message: "An overall pick cannot be used twice" });
});

function store() { return new DraftStore(); }

export async function GET() {
  try {
    return NextResponse.json(store().getSession("local-draft") ?? { id: "local-draft", teamName: "My XI", notes: "", picks: [] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Draft store unavailable" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const input = sessionSchema.parse(await request.json());
    return NextResponse.json(store().saveSession({ id: "local-draft", ...input }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid draft session" }, { status: 400 });
  }
}
