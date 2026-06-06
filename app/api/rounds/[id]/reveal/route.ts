import { NextResponse } from "next/server";
import { getRound, revealRound } from "@/lib/db";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const round = await getRound(id);
    if (!round) return NextResponse.json({ error: "Round not found" }, { status: 404 });
    if (round.status === "CREATED") return NextResponse.json({ error: "Round not started" }, { status: 400 });
    const revealed = await revealRound(id);
    return NextResponse.json({
      serverSeed: revealed?.serverSeed,
      combinedSeed: revealed?.combinedSeed,
      pegMapHash: revealed?.pegMapHash,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
