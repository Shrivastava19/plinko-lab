import { NextResponse } from "next/server";
import {
  makeCommit,
  makeCombinedSeed,
  seedFromHex,
  makePRNG,
  generatePegMap,
  hashPegMap,
  computePath,
  getMultiplier,
} from "@/lib/engine";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const serverSeed = searchParams.get("serverSeed") ?? "";
    const clientSeed = searchParams.get("clientSeed") ?? "";
    const nonce = searchParams.get("nonce") ?? "";
    const dropColumn = Math.max(0, Math.min(12, parseInt(searchParams.get("dropColumn") ?? "6")));

    if (!serverSeed || !clientSeed || !nonce) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
    }

    const commitHex = makeCommit(serverSeed, nonce);
    const combinedSeed = makeCombinedSeed(serverSeed, clientSeed, nonce);
    const seed = seedFromHex(combinedSeed);
    const prng = makePRNG(seed);
    const pegMap = generatePegMap(prng, 12);
    const pegMapHash = hashPegMap(pegMap);
    const { decisions, binIndex } = computePath(prng, pegMap, dropColumn, 12);
    const payoutMultiplier = getMultiplier(binIndex);

    return NextResponse.json({
      commitHex,
      combinedSeed,
      pegMapHash,
      binIndex,
      decisions,
      payoutMultiplier,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
