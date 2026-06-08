export interface Round {
  id: string;
  createdAt: string;
  status: string;
  nonce: string;
  commitHex: string;
  serverSeed: string;
  clientSeed: string;
  combinedSeed: string;
  pegMapHash: string;
  rows: number;
  dropColumn: number;
  binIndex: number;
  payoutMultiplier: number;
  betCents: number;
  pathJson: string;
  revealedAt: string | null;
}

const store = new Map<string, Round>();

export async function createRound(data: {
  id: string;
  nonce: string;
  commitHex: string;
  serverSeed: string;
}) {
  const round: Round = {
    id: data.id,
    createdAt: new Date().toISOString(),
    status: "CREATED",
    nonce: data.nonce,
    commitHex: data.commitHex,
    serverSeed: data.serverSeed,
    clientSeed: "",
    combinedSeed: "",
    pegMapHash: "",
    rows: 12,
    dropColumn: 6,
    binIndex: 0,
    payoutMultiplier: 1,
    betCents: 100,
    pathJson: "[]",
    revealedAt: null,
  };
  store.set(data.id, round);
  return round;
}

export async function startRound(
  id: string,
  data: {
    clientSeed: string;
    combinedSeed: string;
    pegMapHash: string;
    dropColumn: number;
    binIndex: number;
    payoutMultiplier: number;
    betCents: number;
    pathJson: string;
  }
) {
  const round = store.get(id);
  if (!round) return null;
  const updated: Round = { ...round, status: "STARTED", ...data };
  store.set(id, updated);
  return updated;
}

export async function revealRound(id: string) {
  const round = store.get(id);
  if (!round) return null;
  const updated: Round = {
    ...round,
    status: "REVEALED",
    revealedAt: new Date().toISOString(),
  };
  store.set(id, updated);
  return updated;
}

export async function getRound(id: string): Promise<Round | null> {
  return store.get(id) ?? null;
}

export async function getRecentRounds(limit = 20): Promise<Round[]> {
  return [...store.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}
