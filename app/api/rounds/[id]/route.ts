import { NextResponse } from "next/server";
import { getRound } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const round = await getRound(id);
    if (!round) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(round);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
