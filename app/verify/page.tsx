"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

const BIN_COLORS = [
  "#ff4d4d","#ff7043","#ffa726","#ffca28","#d4e157","#66bb6a",
  "#26c6da","#66bb6a","#d4e157","#ffca28","#ffa726","#ff7043","#ff4d4d"
];

interface VerifyResult {
  commitHex: string;
  combinedSeed: string;
  pegMapHash: string;
  binIndex: number;
  decisions: string[];
  payoutMultiplier: number;
}

interface StoredRound {
  id: string;
  status: string;
  nonce: string;
  commitHex: string;
  serverSeed?: string | null;
  clientSeed: string;
  combinedSeed: string;
  pegMapHash: string;
  dropColumn: number;
  binIndex: number;
  decisions: string[];
  payoutMultiplier: number;
  pathJson?: string;
}

function VerifyForm() {
  const searchParams = useSearchParams();
  const [roundId, setRoundId] = useState(searchParams.get("roundId") ?? "");
  const [serverSeed, setServerSeed] = useState(searchParams.get("serverSeed") ?? "");
  const [clientSeed, setClientSeed] = useState(searchParams.get("clientSeed") ?? "");
  const [nonce, setNonce] = useState(searchParams.get("nonce") ?? "");
  const [dropColumn, setDropColumn] = useState(searchParams.get("dropColumn") ?? "6");
  const [storedRound, setStoredRound] = useState<StoredRound | null>(null);
  const [matchResults, setMatchResults] = useState<{
    commitHex: boolean;
    combinedSeed: boolean;
    pegMapHash: boolean;
    binIndex: boolean;
    decisions: boolean;
  } | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  
  const [theme, setTheme] = useState<"dark" | "light" | "dungeon" | "cyberpunk">("dark");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("plinko-theme");
      if (stored && ["dark", "light", "dungeon", "cyberpunk"].includes(stored)) {
        setTheme(stored as any);
        document.documentElement.setAttribute("data-theme", stored);
      }
    }
  }, []);

  const verify = async () => {
    setLoading(true);
    setError("");
    setResult(null);
    setStoredRound(null);
    setMatchResults(null);
    
    try {
      let storedRoundData: StoredRound | null = null;
      let serverSeedToUse = serverSeed;
      let clientSeedToUse = clientSeed;
      let nonceToUse = nonce;
      let dropColumnToUse = dropColumn;

      if (roundId.trim()) {
        const roundRes = await fetch(`/api/rounds/${encodeURIComponent(roundId.trim())}`);
        const roundData = await roundRes.json();
        if (!roundRes.ok || roundData.error) {
          throw new Error(roundData.error || "Failed to fetch stored round");
        }
        storedRoundData = roundData;
        setStoredRound(roundData);
        
        if (roundData.serverSeed) {
          serverSeedToUse = roundData.serverSeed;
          setServerSeed(roundData.serverSeed);
        }
        if (roundData.clientSeed) {
          clientSeedToUse = roundData.clientSeed;
          setClientSeed(roundData.clientSeed);
        }
        if (typeof roundData.dropColumn === "number") {
          dropColumnToUse = String(roundData.dropColumn);
          setDropColumn(String(roundData.dropColumn));
        }
        if (roundData.nonce) {
          nonceToUse = roundData.nonce;
          setNonce(roundData.nonce);
        }
      }

      const res = await fetch(
        `/api/verify?serverSeed=${encodeURIComponent(serverSeedToUse)}&clientSeed=${encodeURIComponent(clientSeedToUse)}&nonce=${encodeURIComponent(nonceToUse)}&dropColumn=${dropColumnToUse}`
      );
      const data = await res.json();
      
      if (data.error) {
        setError(data.error);
      } else {
        setResult(data);
        if (storedRoundData) {
          const decisionsFromStored = storedRoundData.decisions ?? JSON.parse(storedRoundData.pathJson ?? "[]");
          setMatchResults({
            commitHex: data.commitHex === storedRoundData.commitHex,
            combinedSeed: data.combinedSeed === storedRoundData.combinedSeed,
            pegMapHash: data.pegMapHash === storedRoundData.pegMapHash,
            binIndex: data.binIndex === storedRoundData.binIndex,
            decisions: JSON.stringify(data.decisions) === JSON.stringify(decisionsFromStored),
          });
        }
      }
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  };

  const testVector = () => {
    setRoundId("");
    setServerSeed("b2a5f3f32a4d9c6ee7a8c1d33456677890abcdeffedcba0987654321ffeeddcc");
    setClientSeed("candidate-hello");
    setNonce("42");
    setDropColumn("6");
  };

  const T = {
    border: "theme-border",
    panel: "theme-bg-secondary",
    accent: "theme-accent theme-accent-hover theme-accent-active",
    btn: "theme-btn-hover border-[var(--border-color)]"
  };

  return (
    <div className="min-h-screen theme-bg-primary theme-text-primary font-mono transition-colors duration-300">
      <header className={`border-b ${T.border} px-6 py-4 flex justify-between items-center theme-bg-secondary`}>
        <div className="flex items-center gap-3">
          <span className="text-3xl">🔍</span>
          <h1 className="text-2xl font-black tracking-[0.25em]">
            PLINKO <span className="theme-text-secondary">VERIFIER</span>
          </h1>
        </div>
        <Link href="/" className={`px-4 py-2 border ${T.border} rounded-xl text-xs font-bold uppercase tracking-wider hover:border-white transition-all active:scale-95 ${T.btn}`}>
          ← Back to Game
        </Link>
      </header>

      <div className="max-w-4xl mx-auto p-6">
        <div className={`theme-bg-secondary border ${T.border} shadow-2xl rounded-3xl p-6 mb-6 theme-border-glow`}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-xs uppercase tracking-widest mb-1.5 opacity-60 font-bold">Provably Fair Verifier</h2>
              <p className="text-sm font-semibold opacity-90">Recompute round outcomes to verify execution fairness.</p>
            </div>
            <div className={`rounded-xl border ${T.border} px-4 py-3 text-xs theme-text-secondary bg-black/10`}>
              Tip: Paste a round ID to fetch and compare against database metrics.
            </div>
          </div>
        </div>

        <div className={`p-6 rounded-3xl border ${T.border} ${T.panel} shadow-xl space-y-5 mb-6`}>
          <div>
            <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Round ID (optional)</label>
            <input type="text" value={roundId} onChange={e => setRoundId(e.target.value)}
              className={`w-full px-4 py-3 bg-black/20 border ${T.border} rounded-2xl text-sm focus:outline-none focus:border-[var(--accent-color)] font-mono`}
              placeholder="Enter database round ID..." />
            <p className="mt-2 text-[10px] opacity-45">If matching, this will overlay live validation metrics side-by-side.</p>
          </div>
          <div>
            <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Server Seed (Hex)</label>
            <input type="text" value={serverSeed} onChange={e => setServerSeed(e.target.value)}
              className={`w-full px-4 py-2.5 bg-black/20 border ${T.border} rounded-xl text-sm focus:outline-none focus:border-[var(--accent-color)] font-mono break-all`}
              placeholder="Enter revealed 64-char hex server seed..." />
          </div>
          <div>
            <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Client Seed</label>
            <input type="text" value={clientSeed} onChange={e => setClientSeed(e.target.value)}
              className={`w-full px-4 py-2.5 bg-black/20 border ${T.border} rounded-xl text-sm focus:outline-none focus:border-[var(--accent-color)] font-mono`}
              placeholder="Enter client seed..." />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Nonce</label>
              <input type="text" value={nonce} onChange={e => setNonce(e.target.value)}
                className={`w-full px-4 py-2.5 bg-black/20 border ${T.border} rounded-xl text-sm focus:outline-none focus:border-[var(--accent-color)] font-mono`}
                placeholder="e.g. 42" />
            </div>
            <div>
              <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Drop Column (0–12)</label>
              <input type="number" value={dropColumn} min={0} max={12} onChange={e => setDropColumn(e.target.value)}
                className={`w-full px-4 py-2.5 bg-black/20 border ${T.border} rounded-xl text-sm focus:outline-none focus:border-[var(--accent-color)] font-mono`} />
            </div>
          </div>

          <div className="flex gap-4 pt-2">
            <button onClick={verify} disabled={loading || (!serverSeed && !roundId)}
              className={`flex-1 py-3.5 rounded-2xl text-white font-extrabold text-sm tracking-widest uppercase disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.98] ${T.accent} cursor-pointer`}>
              {loading ? "VERIFYING..." : "✅ VERIFY OUTCOME"}
            </button>
            <button onClick={testVector}
              className={`px-5 py-3.5 border ${T.border} rounded-2xl text-xs uppercase tracking-widest text-slate-100 hover:bg-white/5 transition-all active:scale-95 ${T.btn} cursor-pointer`}>
              Load Vector
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-950/40 border border-red-700/60 text-red-300 rounded-3xl p-5 mb-6 text-sm shadow-xl animate-fade-in">
            <div className="font-extrabold mb-1 uppercase tracking-widest">Verification failed</div>
            <div>{error}</div>
          </div>
        )}

        {storedRound && (
          <div className={`theme-bg-secondary border ${T.border} rounded-3xl p-6 mb-6 shadow-xl animate-fade-in`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--border-color)]/30 pb-4">
              <div>
                <div className="text-xs uppercase tracking-widest opacity-60 font-bold">Database Record</div>
                <div className="mt-1 text-sm font-semibold opacity-95">Round data comparison check</div>
              </div>
              <div className="rounded-full border border-yellow-500/40 bg-yellow-950/30 px-3 py-1 text-[10px] uppercase font-bold tracking-widest text-yellow-300">
                {storedRound.status}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs mt-5">
              <div className="bg-black/20 p-3.5 rounded-2xl border theme-border">
                <div className="opacity-50 font-bold uppercase tracking-widest text-[9px] mb-1">Round ID</div>
                <div className="font-mono break-all">{storedRound.id}</div>
              </div>
              <div className="bg-black/20 p-3.5 rounded-2xl border theme-border">
                <div className="opacity-50 font-bold uppercase tracking-widest text-[9px] mb-1">Status</div>
                <div className={storedRound.status === "REVEALED" ? "text-emerald-400 font-bold" : "text-yellow-400 font-bold"}>{storedRound.status}</div>
              </div>
              <div className="bg-black/20 p-3.5 rounded-2xl border theme-border">
                <div className="opacity-50 font-bold uppercase tracking-widest text-[9px] mb-1">Drop Column</div>
                <div className="font-bold">{storedRound.dropColumn}</div>
              </div>
              <div className="bg-black/20 p-3.5 rounded-2xl border theme-border">
                <div className="opacity-50 font-bold uppercase tracking-widest text-[9px] mb-1">Bin Index</div>
                <div className="font-bold">{storedRound.binIndex}</div>
              </div>
            </div>
            {matchResults && (
              <div className="mt-5 space-y-2.5">
                {[
                  { label: "Commit Hex Hash Match", ok: matchResults.commitHex },
                  { label: "Combined Seed Key Match", ok: matchResults.combinedSeed },
                  { label: "Peg Map Matrix Hash Match", ok: matchResults.pegMapHash },
                  { label: "Bin Outcome Index Match", ok: matchResults.binIndex },
                  { label: "Path Decisions Sequence Match", ok: matchResults.decisions },
                ].map(({ label, ok }) => (
                  <div key={label} className={`flex items-center justify-between p-4 rounded-2xl border ${
                    ok 
                      ? "bg-emerald-950/30 border-emerald-500/30 text-emerald-300" 
                      : "bg-rose-950/30 border-rose-500/30 text-rose-300"
                  }`}>
                    <span className="font-semibold text-xs">{label}</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest">{ok ? "VERIFIED" : "MISMATCH"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {result && (
          <div className={`theme-bg-secondary border ${T.border} rounded-3xl p-6 mb-6 shadow-xl animate-fade-in`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border-color)]/30 pb-4 mb-4">
              <div>
                <h2 className="text-xs uppercase tracking-widest opacity-60 font-bold">Verification Engine output</h2>
                <p className="text-sm opacity-90 mt-0.5">Outputs calculated via the raw parameters.</p>
              </div>
              <div className="rounded-full bg-black/25 px-4 py-2 text-xs font-bold uppercase tracking-wider text-green-400">
                {result.binIndex === 6 ? "Center chute" : "Bin " + result.binIndex} • {result.payoutMultiplier}x
              </div>
            </div>

            <div className="rounded-3xl border theme-border bg-black/25 p-6 mb-6 text-center shadow-inner">
              <div className="text-5xl font-black mb-2" style={{ color: BIN_COLORS[result.binIndex] }}>
                Bin #{result.binIndex}
              </div>
              <div className="text-xl font-extrabold uppercase tracking-wide opacity-80" style={{ color: BIN_COLORS[result.binIndex] }}>
                Payout Multiplier: {result.payoutMultiplier}x
              </div>
            </div>

            <div className="mb-6 bg-black/20 p-4 rounded-2xl border theme-border">
              <div className="text-xs uppercase tracking-widest mb-3 opacity-60 font-bold">Computed Path Decisions</div>
              <div className="flex flex-wrap gap-2">
                {result.decisions.map((d, i) => (
                  <span key={i} className={"w-8 h-8 flex items-center justify-center rounded-xl text-xs font-black border transition-all " + (d === "L" ? "border-blue-500/50 text-blue-400 bg-blue-950/20" : "border-amber-500/50 text-amber-400 bg-amber-950/20")}>
                    {d}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-3.5 text-xs">
              {[
                { label: "Commit Hex", value: result.commitHex },
                { label: "Combined Seed", value: result.combinedSeed },
                { label: "Peg Map Hash", value: result.pegMapHash },
              ].map(({ label, value }) => (
                <div key={label} className="bg-black/20 p-4 rounded-2xl border theme-border">
                  <div className="opacity-50 mb-1.5 uppercase font-bold tracking-widest text-[9px]">{label}</div>
                  <div className="font-mono break-all opacity-90">{value}</div>
                </div>
              ))}
            </div>

            {nonce === "42" && clientSeed === "candidate-hello" && (
              <div className="mt-5 p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 text-xs animate-pulse">
                <div className="text-emerald-400 font-extrabold uppercase tracking-wider mb-2">✅ Assignment Test Vector Check</div>
                <div className="space-y-1 font-mono">
                  <div className={result.commitHex === "bb9acdc67f3f18f3345236a01f0e5072596657a9005c7d8a22cff061451a6b34" ? "text-emerald-400" : "text-red-400"}>
                    commitHex: {result.commitHex === "bb9acdc67f3f18f3345236a01f0e5072596657a9005c7d8a22cff061451a6b34" ? "✅ MATCH" : "❌ MISMATCH"}
                  </div>
                  <div className={result.combinedSeed === "e1dddf77de27d395ea2be2ed49aa2a59bd6bf12ee8d350c16c008abd406c07e0" ? "text-emerald-400" : "text-red-400"}>
                    combinedSeed: {result.combinedSeed === "e1dddf77de27d395ea2be2ed49aa2a59bd6bf12ee8d350c16c008abd406c07e0" ? "✅ MATCH" : "❌ MISMATCH"}
                  </div>
                  <div className={result.binIndex === 6 ? "text-emerald-400" : "text-red-400"}>
                    binIndex (drop=6): {result.binIndex === 6 ? "✅ = 6" : "❌ got " + result.binIndex}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className={`mt-6 theme-bg-secondary border ${T.border} rounded-3xl p-6 text-xs opacity-75 leading-relaxed shadow-lg`}>
          <h3 className="font-extrabold mb-3 uppercase tracking-widest opacity-100 border-b border-[var(--border-color)]/30 pb-2">Provable Fairness Protocol Spec</h3>
          <p className="mb-2.5"><strong>1. Server Commit:</strong> Before slotting input, server hashes secret seed: <code>commitHex = SHA256(serverSeed + ":" + nonce)</code>. Published pre-round.</p>
          <p className="mb-2.5"><strong>2. Seed Reveal:</strong> After round execution, the server reveals its raw <code>serverSeed</code>. You verify it hashes back to the committed hash.</p>
          <p className="mb-2.5"><strong>3. Combined Seed:</strong> Outputs follow deterministic math generated by combined hashes: <code>combinedSeed = SHA256(serverSeed + ":" + clientSeed + ":" + nonce)</code>.</p>
          <p><strong>4. PRNG Pathing:</strong> xorshift32 initializes with the combined seed, constructing pathing steps row-by-row. Outputs remain completely verifyable by third-party checks.</p>
        </div>
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center text-violet-200">Loading...</div>}>
      <VerifyForm />
    </Suspense>
  );
}
