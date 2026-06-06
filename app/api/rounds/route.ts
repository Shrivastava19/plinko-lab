import { NextResponse } from "next/server";
import { getRecentRounds } from "@/lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(50, parseInt(searchParams.get("limit") ?? "20"));
    const rounds = await getRecentRounds(limit);
    return NextResponse.json(rounds);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
