import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "planned",
    capabilities: ["lineup", "bench-order", "waivers", "trades", "matchup-strategy"],
    message: "Phase two is intentionally paused until the draft MVP is connected and verified.",
  }, { status: 501 });
}
