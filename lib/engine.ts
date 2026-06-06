import crypto from "crypto";

// ─── Hashing ────────────────────────────────────────────────────────────────

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

export function makeCommit(serverSeed: string, nonce: string): string {
  return sha256(`${serverSeed}:${nonce}`);
}

export function makeCombinedSeed(
  serverSeed: string,
  clientSeed: string,
  nonce: string
): string {
  return sha256(`${serverSeed}:${clientSeed}:${nonce}`);
}

// ─── xorshift32 PRNG ────────────────────────────────────────────────────────
// Seeded from first 4 bytes (big-endian) of combinedSeed hex

export function seedFromHex(hexStr: string): number {
  const bytes = hexStr.slice(0, 8); // first 4 bytes = 8 hex chars
  return parseInt(bytes, 16) >>> 0; // unsigned 32-bit
}

export function xorshift32(state: number): number {
  let x = state >>> 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

export function makePRNG(seed: number) {
  let state = seed >>> 0;
  if (state === 0) state = 1; // xorshift32 must not be 0
  return {
    rand(): number {
      state = xorshift32(state);
      return state / 4294967296; // divide by 2^32 → [0, 1)
    },
    getState() {
      return state;
    },
  };
}

// ─── Peg Map ─────────────────────────────────────────────────────────────────

export type PegMap = number[][]; // [row][pegIndex] = leftBias

export function generatePegMap(prng: ReturnType<typeof makePRNG>, rows = 12): PegMap {
  const pegMap: PegMap = [];
  for (let r = 0; r < rows; r++) {
    const row: number[] = [];
    for (let p = 0; p <= r; p++) {
      const raw = 0.5 + (prng.rand() - 0.5) * 0.2;
      row.push(parseFloat(raw.toFixed(6)));
    }
    pegMap.push(row);
  }
  return pegMap;
}

export function hashPegMap(pegMap: PegMap): string {
  return sha256(JSON.stringify(pegMap));
}

// ─── Drop Path ───────────────────────────────────────────────────────────────

export type Decision = "L" | "R";

export function computePath(
  prng: ReturnType<typeof makePRNG>,
  pegMap: PegMap,
  dropColumn: number,
  rows = 12
): { decisions: Decision[]; binIndex: number } {
  const R = rows;
  const adj = (dropColumn - Math.floor(R / 2)) * 0.01;
  let pos = 0;
  const decisions: Decision[] = [];

  for (let r = 0; r < R; r++) {
    const pegIndex = Math.min(pos, r);
    const leftBias = pegMap[r][pegIndex];
    const biasP = Math.max(0, Math.min(1, leftBias + adj));
    const rnd = prng.rand();
    if (rnd < biasP) {
      decisions.push("L");
    } else {
      decisions.push("R");
      pos += 1;
    }
  }

  return { decisions, binIndex: pos };
}

// ─── Payout Table ────────────────────────────────────────────────────────────

export const PAYOUT_TABLE: number[] = [
  10, 3, 1.5, 1, 0.5, 0.3, 0.2, 0.3, 0.5, 1, 1.5, 3, 10,
];

export function getMultiplier(binIndex: number): number {
  return PAYOUT_TABLE[binIndex] ?? 1;
}

// ─── Full Round Engine ───────────────────────────────────────────────────────

export function runRound(
  serverSeed: string,
  clientSeed: string,
  nonce: string,
  dropColumn: number,
  rows = 12
) {
  const commitHex = makeCommit(serverSeed, nonce);
  const combinedSeed = makeCombinedSeed(serverSeed, clientSeed, nonce);
  const seed = seedFromHex(combinedSeed);
  const prng = makePRNG(seed);

  const pegMap = generatePegMap(prng, rows);
  const pegMapHash = hashPegMap(pegMap);
  const { decisions, binIndex } = computePath(prng, pegMap, dropColumn, rows);
  const payoutMultiplier = getMultiplier(binIndex);

  return {
    commitHex,
    combinedSeed,
    pegMap,
    pegMapHash,
    decisions,
    binIndex,
    payoutMultiplier,
  };
}
