import { NextResponse } from "next/server";
import { FantraxClient, fantraxSecretSchema } from "@/providers/fantrax";
import { FantraxSessionStore } from "@/server/fantrax-session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "draftline_fantrax_session";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { secretId?: unknown };
    const secretId = fantraxSecretSchema.parse(body.secretId);
    const client = new FantraxClient(secretId);
    const leagues = await client.getLeagues();
    if (!leagues.length) throw new Error("Fantrax returned no leagues for this Secret ID.");
    const session = new FantraxSessionStore().create(secretId, leagues);
    const response = NextResponse.json({ connected: true, leagues });
    response.cookies.set(COOKIE_NAME, session.id, {
      httpOnly: true,
      sameSite: "strict",
      secure: new URL(request.url).protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return response;
  } catch (error) {
    return NextResponse.json({ connected: false, error: safeError(error) }, { status: 400 });
  }
}

function safeError(error: unknown) {
  if (!(error instanceof Error)) return "Fantrax connection failed.";
  if (/secret/i.test(error.message) && /invalid|incorrect|unauthor/i.test(error.message)) return "Fantrax rejected that Secret ID. Copy it again from your Fantrax profile.";
  return error.message;
}
