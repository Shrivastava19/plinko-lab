import {
  sha256,
  makeCommit,
  makeCombinedSeed,
  seedFromHex,
  makePRNG,
  xorshift32,
  generatePegMap,
  hashPegMap,
  computePath,
  runRound,
} from "../lib/engine";

// ─── Test Vectors from assignment ────────────────────────────────────────────
const SERVER_SEED = "b2a5f3f32a4d9c6ee7a8c1d33456677890abcdeffedcba0987654321ffeeddcc";
const NONCE = "42";
const CLIENT_SEED = "candidate-hello";
const DROP_COLUMN = 6;

const EXPECTED_COMMIT = "bb9acdc67f3f18f3345236a01f0e5072596657a9005c7d8a22cff061451a6b34";
const EXPECTED_COMBINED = "e1dddf77de27d395ea2be2ed49aa2a59bd6bf12ee8d350c16c008abd406c07e0";

describe("SHA-256 hashing", () => {
  test("commitHex matches test vector", () => {
    const commit = makeCommit(SERVER_SEED, NONCE);
    expect(commit).toBe(EXPECTED_COMMIT);
  });

  test("combinedSeed matches test vector", () => {
    const combined = makeCombinedSeed(SERVER_SEED, CLIENT_SEED, NONCE);
    expect(combined).toBe(EXPECTED_COMBINED);
  });
});

describe("xorshift32 PRNG", () => {
  test("seed extraction from hex", () => {
    const seed = seedFromHex(EXPECTED_COMBINED);
    // First 4 bytes of e1dddf77... = e1dddf77 = 3789234039
    expect(seed).toBe(0xe1dddf77 >>> 0);
  });

  test("PRNG produces expected first 5 values", () => {
    const seed = seedFromHex(EXPECTED_COMBINED);
    const prng = makePRNG(seed);
    const values = Array.from({ length: 5 }, () => prng.rand());

    // Expected from assignment (approx):
    const EXPECTED = [0.1106166649, 0.7625129214, 0.0439292176, 0.4578678815, 0.3438999297];
    EXPECTED.forEach((expected, i) => {
      expect(values[i]).toBeCloseTo(expected, 5);
    });
  });

  test("xorshift32 is deterministic", () => {
    const a = xorshift32(12345);
    const b = xorshift32(12345);
    expect(a).toBe(b);
  });

  test("PRNG values are in [0, 1)", () => {
    const prng = makePRNG(0xdeadbeef);
    for (let i = 0; i < 100; i++) {
      const v = prng.rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("Peg map generation", () => {
  test("peg map row 0 matches test vector", () => {
    const seed = seedFromHex(EXPECTED_COMBINED);
    const prng = makePRNG(seed);
    const pegMap = generatePegMap(prng, 12);

    expect(pegMap[0]).toHaveLength(1);
    expect(pegMap[0][0]).toBeCloseTo(0.422123, 5);
  });

  test("peg map row 1 matches test vector", () => {
    const seed = seedFromHex(EXPECTED_COMBINED);
    const prng = makePRNG(seed);
    const pegMap = generatePegMap(prng, 12);

    expect(pegMap[1]).toHaveLength(2);
    expect(pegMap[1][0]).toBeCloseTo(0.552503, 5);
    expect(pegMap[1][1]).toBeCloseTo(0.408786, 5);
  });

  test("peg map row 2 matches test vector", () => {
    const seed = seedFromHex(EXPECTED_COMBINED);
    const prng = makePRNG(seed);
    const pegMap = generatePegMap(prng, 12);

    expect(pegMap[2]).toHaveLength(3);
    expect(pegMap[2][0]).toBeCloseTo(0.491574, 5);
    expect(pegMap[2][1]).toBeCloseTo(0.468780, 5);
    expect(pegMap[2][2]).toBeCloseTo(0.436540, 5);
  });

  test("all leftBias values are in [0.4, 0.6]", () => {
    const prng = makePRNG(0xabcdef01);
    const pegMap = generatePegMap(prng, 12);
    pegMap.forEach(row => {
      row.forEach(bias => {
        expect(bias).toBeGreaterThanOrEqual(0.4);
        expect(bias).toBeLessThanOrEqual(0.6);
      });
    });
  });

  test("pegMapHash is stable (deterministic)", () => {
    const prng1 = makePRNG(seedFromHex(EXPECTED_COMBINED));
    const prng2 = makePRNG(seedFromHex(EXPECTED_COMBINED));
    const map1 = generatePegMap(prng1, 12);
    const map2 = generatePegMap(prng2, 12);
    expect(hashPegMap(map1)).toBe(hashPegMap(map2));
  });
});

describe("Path computation", () => {
  test("center drop (dropColumn=6) yields binIndex=6 for test vector", () => {
    const seed = seedFromHex(EXPECTED_COMBINED);
    const prng = makePRNG(seed);
    const pegMap = generatePegMap(prng, 12);
    const { binIndex } = computePath(prng, pegMap, DROP_COLUMN, 12);
    expect(binIndex).toBe(6);
  });

  test("binIndex is always in [0, 12]", () => {
    for (let col = 0; col <= 12; col++) {
      const prng = makePRNG(0xdeadbeef + col);
      const pegMap = generatePegMap(prng, 12);
      const prng2 = makePRNG(0xdeadbeef + col);
      generatePegMap(prng2, 12); // advance PRNG same way
      const { binIndex } = computePath(prng, pegMap, col, 12);
      expect(binIndex).toBeGreaterThanOrEqual(0);
      expect(binIndex).toBeLessThanOrEqual(12);
    }
  });

  test("decisions array has exactly 12 entries", () => {
    const prng = makePRNG(seedFromHex(EXPECTED_COMBINED));
    const pegMap = generatePegMap(prng, 12);
    const { decisions } = computePath(prng, pegMap, 6, 12);
    expect(decisions).toHaveLength(12);
    decisions.forEach(d => expect(["L", "R"]).toContain(d));
  });
});

describe("Replay determinism", () => {
  test("same inputs always produce same output", () => {
    const r1 = runRound(SERVER_SEED, CLIENT_SEED, NONCE, DROP_COLUMN);
    const r2 = runRound(SERVER_SEED, CLIENT_SEED, NONCE, DROP_COLUMN);
    expect(r1.binIndex).toBe(r2.binIndex);
    expect(r1.decisions).toEqual(r2.decisions);
    expect(r1.pegMapHash).toBe(r2.pegMapHash);
    expect(r1.combinedSeed).toBe(r2.combinedSeed);
  });

  test("different clientSeed produces different result", () => {
    const r1 = runRound(SERVER_SEED, CLIENT_SEED, NONCE, DROP_COLUMN);
    const r2 = runRound(SERVER_SEED, "different-seed", NONCE, DROP_COLUMN);
    // Overwhelmingly likely to differ
    expect(r1.combinedSeed).not.toBe(r2.combinedSeed);
  });

  test("full test vector integration", () => {
    const result = runRound(SERVER_SEED, CLIENT_SEED, NONCE, DROP_COLUMN);
    expect(result.commitHex).toBe(EXPECTED_COMMIT);
    expect(result.combinedSeed).toBe(EXPECTED_COMBINED);
    expect(result.binIndex).toBe(6);
  });
});
