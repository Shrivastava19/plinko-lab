import { NextResponse } from "next/server";
import { getRound, startRound } from "@/lib/db";
import {
  makeCombinedSeed, seedFromHex, makePRNG,
  generatePegMap, hashPegMap, computePath, getMultiplier,
} from "@/lib/engine";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const round = await getRound(id);
    if (!round) return NextResponse.json({ error: "Round not found" }, { status: 404 });
    if (round.status !== "CREATED") return NextResponse.json({ error: "Round already started" }, { status: 400 });

    const body = await req.json();
    const clientSeed: string = (body.clientSeed ?? "anonymous").trim() || "anonymous";
    const betCents: number = Math.max(1, Math.floor(Number(body.betCents ?? 100)));
    const dropColumn: number = Math.max(0, Math.min(12, Math.floor(Number(body.dropColumn ?? 6))));

    const serverSeed = round.serverSeed as string;
    const nonce = round.nonce as string;
    const rows = 12;

    const combinedSeed = makeCombinedSeed(serverSeed, clientSeed, nonce);
    const seed = seedFromHex(combinedSeed);
    const prng = makePRNG(seed);
    const pegMap = generatePegMap(prng, rows);
    const pegMapHash = hashPegMap(pegMap);
    const { decisions, binIndex } = computePath(prng, pegMap, dropColumn, rows);
    const payoutMultiplier = getMultiplier(binIndex);

    await startRound(id, { clientSeed, combinedSeed, pegMapHash, dropColumn, binIndex, payoutMultiplier, betCents, pathJson: JSON.stringify(decisions) });

    return NextResponse.json({ roundId: id, pegMapHash, rows, binIndex, decisions, payoutMultiplier });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
