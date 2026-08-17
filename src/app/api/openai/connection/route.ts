import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { FantraxSessionStore } from "@/server/fantrax-session-store";
import { OpenAIConnectionStore, OPENAI_MODEL } from "@/server/openai-connection-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "draftline_fantrax_session";
const apiKeySchema = z.string().trim().min(20).max(500).refine((value) => value.startsWith("sk-"), "Enter an OpenAI Platform API key beginning with sk-.");

export async function GET() {
  try {
    const ownerSessionId = await getOwnerSessionId();
    const connection = new OpenAIConnectionStore().get(ownerSessionId);
    return NextResponse.json({ connected: Boolean(connection), model: connection?.model ?? OPENAI_MODEL, connectedAt: connection?.connectedAt });
  } catch {
    return NextResponse.json({ connected: false, model: OPENAI_MODEL });
  }
}

export async function POST(request: Request) {
  try {
    const ownerSessionId = await getOwnerSessionId();
    const input = await request.json() as { apiKey?: unknown };
    const apiKey = apiKeySchema.parse(input.apiKey);
    const client = new OpenAI({ apiKey });
    await client.models.retrieve(OPENAI_MODEL);
    new OpenAIConnectionStore().save(ownerSessionId, apiKey);
    return NextResponse.json({ connected: true, model: OPENAI_MODEL });
  } catch (error) {
    return NextResponse.json({ connected: false, model: OPENAI_MODEL, error: friendlyOpenAIError(error) }, { status: 400 });
  }
}

export async function DELETE() {
  try {
    const ownerSessionId = await getOwnerSessionId();
    new OpenAIConnectionStore().delete(ownerSessionId);
  } catch { /* Already disconnected. */ }
  return NextResponse.json({ connected: false, model: OPENAI_MODEL });
}

async function getOwnerSessionId() {
  const id = (await cookies()).get(COOKIE_NAME)?.value;
  if (!id || !new FantraxSessionStore().get(id)) throw new Error("Connect Fantrax before connecting OpenAI.");
  return id;
}

function friendlyOpenAIError(error: unknown) {
  if (error instanceof OpenAI.AuthenticationError) return "OpenAI rejected that API key. Create a new key in the OpenAI Platform dashboard.";
  if (error instanceof OpenAI.PermissionDeniedError || error instanceof OpenAI.NotFoundError) return `${OPENAI_MODEL} is not available to this API project.`;
  if (error instanceof OpenAI.RateLimitError) return "This OpenAI API project has no available quota or has reached its rate limit.";
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Invalid API key.";
  return error instanceof Error ? error.message : "OpenAI connection failed.";
}
