import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { FantraxClient, fantraxLeagueIdSchema } from "@/providers/fantrax";
import { FantraxSessionStore } from "@/server/fantrax-session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "draftline_fantrax_session";

export async function GET() {
  try {
    const session = await getSession();
    if (!session.selectedLeagueId) return NextResponse.json({ connected: true, leagues: session.leagues, selected: false });
    const client = new FantraxClient(session.userSecretId);
    const currentLeagues = await client.getLeagues();
    const selected = currentLeagues.find((league) => league.id === session.selectedLeagueId);
    const snapshot = await client.getSnapshot(session.selectedLeagueId, selected?.ownedTeamIds);
    return NextResponse.json({ connected: true, leagues: session.leagues, selected: true, snapshot });
  } catch (error) {
    return NextResponse.json({ connected: false, error: error instanceof Error ? error.message : "Fantrax session unavailable." }, { status: 401 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    const body = await request.json() as { leagueId?: unknown };
    const leagueId = fantraxLeagueIdSchema.parse(body.leagueId);
    const client = new FantraxClient(session.userSecretId);
    const currentLeagues = await client.getLeagues();
    const selected = currentLeagues.find((league) => league.id === leagueId);
    if (!selected) throw new Error("That league does not belong to the connected Fantrax account.");
    const snapshot = await client.getSnapshot(leagueId, selected.ownedTeamIds);
    new FantraxSessionStore().selectLeague(session.id, leagueId);
    return NextResponse.json({ connected: true, selected: true, snapshot });
  } catch (error) {
    return NextResponse.json({ connected: false, error: error instanceof Error ? error.message : "League selection failed." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const cookieStore = await cookies();
  const id = cookieStore.get(COOKIE_NAME)?.value;
  if (id) new FantraxSessionStore().delete(id);
  const response = NextResponse.json({ connected: false });
  response.cookies.set(COOKIE_NAME, "", { httpOnly: true, sameSite: "strict", secure: new URL(request.url).protocol === "https:", path: "/", maxAge: 0 });
  return response;
}

async function getSession() {
  const id = (await cookies()).get(COOKIE_NAME)?.value;
  if (!id) throw new Error("No Fantrax connection found. Connect again in setup.");
  const session = new FantraxSessionStore().get(id);
  if (!session) throw new Error("Your Fantrax connection has expired. Connect again in setup.");
  return session;
}
