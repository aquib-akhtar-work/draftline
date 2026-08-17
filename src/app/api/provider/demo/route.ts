import { NextResponse } from "next/server";
import { getDemoSnapshot } from "@/providers/demo";

export async function GET() {
  return NextResponse.json(getDemoSnapshot(), {
    headers: { "cache-control": "private, max-age=30" },
  });
}
