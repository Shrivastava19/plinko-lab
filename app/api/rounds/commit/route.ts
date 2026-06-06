import { NextResponse } from "next/server";
import crypto from "crypto";
import { makeCommit } from "@/lib/engine";
import { createRound } from "@/lib/db";

function cuid(): string {
  return "c" + crypto.randomBytes(12).toString("hex");
}

export async function POST() {
  try {
    const serverSeed = crypto.randomBytes(32).toString("hex");
    const nonce = crypto.randomInt(1, 999999).toString();
    const commitHex = makeCommit(serverSeed, nonce);
    const id = cuid();

    await createRound({ id, nonce, commitHex, serverSeed });

    return NextResponse.json({ roundId: id, commitHex, nonce });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
