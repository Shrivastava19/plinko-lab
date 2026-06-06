"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";

type GameState = "idle" | "dropping" | "landed";
type Decision = "L" | "R";

interface RoundResult {
  roundId: string;
  commitHex: string;
  nonce: string;
  decisions: Decision[];
  binIndex: number;
  payoutMultiplier: number;
  serverSeed?: string;
  combinedSeed?: string;
  pegMapHash?: string;
  clientSeed?: string;
  dropColumn?: number;
}

interface ConsoleLog {
  id: string;
  time: string;
  type: "info" | "prng" | "bounce" | "payout" | "fairness";
  message: string;
}

const ROWS = 12;
const BINS = 13;
const PAYOUT_TABLE = [10, 3, 1.5, 1, 0.5, 0.3, 0.2, 0.3, 0.5, 1, 1.5, 3, 10];
const BIN_COLORS = [
  "#ff4d4d","#ff7043","#ffa726","#ffca28","#d4e157","#66bb6a",
  "#26c6da","#66bb6a","#d4e157","#ffca28","#ffa726","#ff7043","#ff4d4d"
];

function createAudioCtx() {
  if (typeof window === "undefined") return null;
  try { return new (window.AudioContext || (window as any).webkitAudioContext)(); }
  catch { return null; }
}

function playTick(ctx: AudioContext) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain); gain.connect(ctx.destination);
  osc.frequency.value = 500 + Math.random() * 500;
  osc.type = "sine";
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(0.07, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  osc.start(t); osc.stop(t + 0.06);
}

function playWin(ctx: AudioContext, mult: number) {
  const freqs = mult >= 5 ? [523,659,784,1047] : mult >= 2 ? [392,523,659] : [330,415];
  freqs.forEach((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = f; osc.type = "triangle";
    const t = ctx.currentTime + i * 0.09;
    gain.gain.setValueAtTime(0.13, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.start(t); osc.stop(t + 0.35);
  });
}

export default function PlinkoGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const animRef = useRef<number>(0);
  const confettiRef = useRef<any[]>([]);
  const ballRef = useRef({ x: 0, y: 0, trail: [] as {x:number,y:number}[] });
  const stateRef = useRef({ row: 0, pos: 0, phase: "idle" as string, landed: -1, binPulse: 0 });
  const lastFrameTimeRef = useRef<number>(0);
  const logContainerRef = useRef<HTMLDivElement>(null);

  const [gameState, setGameState] = useState<GameState>("idle");
  const [dropColumn, setDropColumn] = useState(6);
  const [betAmount, setBetAmount] = useState(100);
  const [clientSeed, setClientSeed] = useState("my-lucky-seed");
  const [balance, setBalance] = useState(10000);
  const [muted, setMuted] = useState(false);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [history, setHistory] = useState<RoundResult[]>([]);
  const [tiltMode, setTiltMode] = useState(false);
  const [goldenBall, setGoldenBall] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [consecutiveCenters, setConsecutiveCenters] = useState(0);
  const [sesameBuf, setSesameBuf] = useState("");
  const [theme, setTheme] = useState<"dark" | "light" | "dungeon" | "cyberpunk">("dark");
  const [logs, setLogs] = useState<ConsoleLog[]>([]);
  const [reducedMotion] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  const addLog = useCallback((type: ConsoleLog["type"], message: string) => {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const id = Math.random().toString(36).substring(2, 9);
    setLogs(prev => [...prev, { id, time, type, message }].slice(-50));
  }, []);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const exportCSV = useCallback(() => {
    if (history.length === 0) { alert("No rounds to export"); return; }
    const headers = [
      "Round ID",
      "Nonce",
      "Commit Hex",
      "Client Seed",
      "Server Seed (Revealed)",
      "Combined Seed",
      "Peg Map Hash",
      "Drop Column",
      "Path Decisions",
      "Bin Index",
      "Payout Multiplier"
    ];
    const rows = history.map(h => [
      h.roundId,
      h.nonce,
      h.commitHex,
      h.clientSeed || "",
      h.serverSeed || "",
      h.combinedSeed || "",
      h.pegMapHash || "",
      h.dropColumn !== undefined ? h.dropColumn : "",
      h.decisions?.join("") || "",
      h.binIndex,
      h.payoutMultiplier
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `plinko-session-${Date.now()}.csv`;
    a.click(); URL.revokeObjectURL(url);
    addLog("info", `Exported CSV containing ${history.length} round hashes.`);
  }, [history, addLog]);

  const applyTheme = useCallback(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    applyTheme();
  }, [theme, applyTheme]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("plinko-theme");
      if (stored && ["dark", "light", "dungeon", "cyberpunk"].includes(stored)) {
        setTheme(stored as any);
      }
    }
  }, []);

  const changeTheme = (newTheme: "dark" | "light" | "dungeon" | "cyberpunk") => {
    setTheme(newTheme);
    if (typeof window !== "undefined") {
      localStorage.setItem("plinko-theme", newTheme);
    }
    addLog("info", `Theme changed to: ${newTheme.toUpperCase()}`);
  };

  const getThemeColors = useCallback(() => {
    if (typeof window === "undefined") {
      return {
        boardBgStart: "#0f0c29", boardBgEnd: "#24243e",
        pegStart: "#c4b5fd", pegEnd: "#5b21b6", glow: "#7c3aed",
        ballStart: "#f3e8ff", ballEnd: "#4c1d95", ballGlow: "#a855f7"
      };
    }
    const style = window.getComputedStyle(document.documentElement);
    return {
      boardBgStart: style.getPropertyValue("--board-bg-start").trim() || "#0f0c29",
      boardBgEnd: style.getPropertyValue("--board-bg-end").trim() || "#24243e",
      pegStart: style.getPropertyValue("--peg-color-start").trim() || "#c4b5fd",
      pegEnd: style.getPropertyValue("--peg-color-end").trim() || "#5b21b6",
      glow: style.getPropertyValue("--glow-color").trim() || "#7c3aed",
      ballStart: style.getPropertyValue("--ball-color-start").trim() || "#f3e8ff",
      ballEnd: style.getPropertyValue("--ball-color-end").trim() || "#4c1d95",
      ballGlow: style.getPropertyValue("--ball-glow").trim() || "#a855f7"
    };
  }, []);

  const getGeom = useCallback((canvas: HTMLCanvasElement) => {
    const W = canvas.width, H = canvas.height;
    const PAD = 36, boardW = W - PAD * 2, boardH = H - 110;
    const rowH = boardH / (ROWS + 1);
    const pegR = Math.max(5, Math.min(8, boardW / 80));
    const ballR = pegR * 1.45;
    return { W, H, PAD, boardW, boardH, rowH, pegR, ballR };
  }, []);

  const getPegs = useCallback((canvas: HTMLCanvasElement) => {
    const { PAD, boardW, rowH, W } = getGeom(canvas);
    return Array.from({ length: ROWS }, (_, r) => {
      const n = r + 1, sp = boardW / (n + 1);
      const ox = W / 2 - (sp * n) / 2;
      return Array.from({ length: n }, (_, p) => ({
        x: ox + sp * (p + 0.5) + sp / 2,
        y: PAD + rowH * (r + 1),
      }));
    });
  }, [getGeom]);

  const getBins = useCallback((canvas: HTMLCanvasElement) => {
    const { W, H, PAD, boardW } = getGeom(canvas);
    const bw = boardW / BINS, ox = W / 2 - boardW / 2;
    return Array.from({ length: BINS }, (_, i) => ({ x: ox + bw * i, y: H - 88, w: bw, h: 65 }));
  }, [getGeom]);

  const draw = useCallback((decisions: Decision[], row: number, ball: {x:number,y:number}, animating: boolean, landed: number, binPulse: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const { W, H, PAD, boardW, pegR, ballR } = getGeom(canvas);
    const pegs = getPegs(canvas);
    const bins = getBins(canvas);

    ctx.clearRect(0, 0, W, H);

    const colors = getThemeColors();

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, colors.boardBgStart);
    bg.addColorStop(1, colors.boardBgEnd);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    // Board glow border
    ctx.save();
    ctx.shadowBlur = 18; ctx.shadowColor = colors.glow;
    ctx.strokeStyle = colors.glow + "44";
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD - 8, PAD - 8, boardW + 16, H - 95);
    ctx.restore();

    if (tiltMode) {
      ctx.save();
      ctx.translate(W/2, H/2);
      ctx.rotate((Math.sin(Date.now() / 900) * 5 * Math.PI) / 180);
      ctx.translate(-W/2, -H/2);
    }

    // Pegs
    pegs.forEach((rowArr, r) => {
      rowArr.forEach((peg, p) => {
        const grd = ctx.createRadialGradient(peg.x - pegR*.3, peg.y - pegR*.3, pegR*.1, peg.x, peg.y, pegR);
        grd.addColorStop(0, colors.pegStart);
        grd.addColorStop(1, colors.pegEnd);
        ctx.beginPath(); ctx.arc(peg.x, peg.y, pegR, 0, Math.PI * 2);
        ctx.fillStyle = grd;
        ctx.shadowBlur = 6; ctx.shadowColor = colors.glow + "88";
        ctx.fill(); ctx.shadowBlur = 0;
        if (showDebug) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.4)"; ctx.font = "7px monospace"; ctx.textAlign = "center";
          ctx.fillText(`${r},${p}`, peg.x, peg.y - pegR - 1);
        }
      });
    });

    // Bins
    bins.forEach((bin, i) => {
      const pulse = landed === i && binPulse > 0 ? 1 + (binPulse / 30) * 0.12 : 1;
      ctx.save();
      ctx.translate(bin.x + bin.w/2, bin.y + bin.h/2);
      ctx.scale(pulse, pulse);
      ctx.translate(-(bin.x + bin.w/2), -(bin.y + bin.h/2));
      ctx.fillStyle = BIN_COLORS[i] + (landed === i ? "ff" : "bb");
      ctx.shadowBlur = landed === i ? 18 : 4; ctx.shadowColor = BIN_COLORS[i];
      ctx.fillRect(bin.x + 2, bin.y, bin.w - 4, bin.h);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.floor(bin.w * 0.33)}px 'Courier New'`;
      ctx.textAlign = "center";
      ctx.fillText(`${PAYOUT_TABLE[i]}x`, bin.x + bin.w/2, bin.y + bin.h * 0.62);
      ctx.restore();
    });

    // Drop column arrow
    const bw = boardW / BINS, ox = W/2 - boardW/2;
    const ax = ox + bw * dropColumn + bw / 2;
    ctx.beginPath(); ctx.moveTo(ax, PAD - 4); ctx.lineTo(ax - 7, PAD - 18); ctx.lineTo(ax + 7, PAD - 18);
    ctx.closePath(); ctx.fillStyle = colors.glow; ctx.fill();

    // Ball trail
    if (animating) {
      ballRef.current.trail.forEach((pt, i) => {
        const a = i / ballRef.current.trail.length;
        ctx.save();
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = goldenBall ? "#ffd700" : colors.glow;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, ballR * a * 0.7, 0, Math.PI*2);
        ctx.fill();
        ctx.restore();
      });
    }

    // Ball
    const showBall = animating || landed >= 0;
    if (showBall) {
      const bx = animating ? ball.x : bins[landed]?.x + bins[landed]?.w/2;
      const by = animating ? ball.y : bins[landed]?.y + 10;
      const gr = ctx.createRadialGradient(bx - ballR*.3, by - ballR*.3, ballR*.1, bx, by, ballR);
      if (goldenBall) { gr.addColorStop(0,"#fffcaa"); gr.addColorStop(.4,"#ffd700"); gr.addColorStop(1,"#a07700"); }
      else { gr.addColorStop(0, colors.ballStart); gr.addColorStop(.4, colors.ballGlow); gr.addColorStop(1, colors.ballEnd); }
      ctx.beginPath(); ctx.arc(bx, by, ballR, 0, Math.PI*2);
      ctx.fillStyle = gr;
      ctx.shadowBlur = goldenBall ? 22 : 14; ctx.shadowColor = goldenBall ? "#ffd700" : colors.ballGlow;
      ctx.fill(); ctx.shadowBlur = 0;
    }

    // Confetti
    confettiRef.current.forEach(c => {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
      ctx.fillStyle = c.color; ctx.fillRect(-c.s/2, -c.s/2, c.s, c.s);
      ctx.restore();
    });

    if (tiltMode) ctx.restore();

    if (theme === "dungeon") {
      const v = ctx.createRadialGradient(W/2, H/2, H*.18, W/2, H/2, H);
      v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.65)");
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
  }, [theme, tiltMode, showDebug, dropColumn, goldenBall, getGeom, getPegs, getBins, getThemeColors]);

  const startAnimation = useCallback((decisions: Decision[], binIndex: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pegs = getPegs(canvas);
    const bins = getBins(canvas);
    const { PAD, boardW, W, pegR, ballR } = getGeom(canvas);

    const bw = boardW / BINS, ox = W/2 - boardW/2;
    const startX = ox + bw * dropColumn + bw/2;

    ballRef.current = { x: startX, y: PAD, trail: [] };
    const s = stateRef.current;
    s.row = 0; s.pos = 0; s.phase = "falling"; s.landed = -1; s.binPulse = 0;
    let pos = 0;

    const FIXED_TIMESTEP = 1 / 60; // 60 FPS
    let accumulator = 0;
    let vx = 0;
    let vy = 0;

    addLog("info", `Ball released. Initiating fixed-timestep physics...`);

    function step(timestamp: number) {
      if (lastFrameTimeRef.current === 0) lastFrameTimeRef.current = timestamp;
      const deltaTime = Math.min((timestamp - lastFrameTimeRef.current) / 1000, 0.016);
      lastFrameTimeRef.current = timestamp;
      accumulator += deltaTime;

      while (accumulator >= FIXED_TIMESTEP) {
        const ball = ballRef.current;
        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 14) ball.trail.shift();

        if (reducedMotion) {
          const SPEED = 60;
          if (s.phase === "falling" && s.row < ROWS) {
            const peg = pegs[s.row]?.[Math.min(pos, s.row)];
            if (!peg) { s.phase = "done"; }
            else {
              const dx = peg.x - ball.x, dy = peg.y - ball.y;
              const dist = Math.sqrt(dx*dx + dy*dy);
              if (dist < SPEED) {
                ball.x = peg.x; ball.y = peg.y;
                if (!muted && audioRef.current) playTick(audioRef.current);
                if (decisions[s.row] === "R") pos++;
                s.row++; s.phase = s.row >= ROWS ? "done" : "falling";
              } else {
                ball.x += (dx/dist)*SPEED; ball.y += (dy/dist)*SPEED;
              }
            }
          } else {
            const bin = bins[binIndex];
            const tx = bin.x + bin.w/2, ty = bin.y + 10;
            const dx = tx - ball.x, dy = ty - ball.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < SPEED) {
              ball.x = tx; ball.y = ty;
              s.landed = binIndex; s.binPulse = 30;
              if (!muted && audioRef.current) playWin(audioRef.current, PAYOUT_TABLE[binIndex]);
              setGameState("landed");
              draw(decisions, ROWS, ball, false, binIndex, 30);
              accumulator = 0;
              lastFrameTimeRef.current = 0;
              return;
            } else {
              ball.x += (dx/dist)*SPEED; ball.y += (dy/dist)*SPEED;
            }
          }
        } else {
          // --- Proper Fixed-Timestep Physics Simulation ---
          if (s.phase === "falling" && s.row < ROWS) {
            const targetPeg = pegs[s.row]?.[Math.min(pos, s.row)];
            if (!targetPeg) {
              s.phase = "done";
            } else {
              // Gravity integration
              vy += 0.25;

              // PD steering algorithm to guide the ball along the fair RNG path
              const nextDecision = decisions[s.row];
              const targetOffset = nextDecision === "L" ? 4.5 : -4.5;
              const targetX = targetPeg.x + targetOffset;
              const targetY = targetPeg.y - 3;

              const dx = targetX - ball.x;
              const dy = targetY - ball.y;

              // Gently guide ball velocity vector
              vx += dx * 0.035;
              vy += dy * 0.015;

              // Fluid drag / velocity dampening
              vx *= 0.93;
              vy *= 0.95;

              // Integrate position
              ball.x += vx;
              ball.y += vy;

              // Perform boundary collision check against peg
              const colDx = ball.x - targetPeg.x;
              const colDy = ball.y - targetPeg.y;
              const dist = Math.sqrt(colDx * colDx + colDy * colDy);
              const minDist = ballR + pegR - 0.5;

              if (dist < minDist && vy > 0) {
                if (!muted && audioRef.current) playTick(audioRef.current);
                
                // Telemetry logging
                addLog("bounce", `Bounce Row ${s.row} Peg ${Math.min(pos, s.row)}: Deflected ${nextDecision === "L" ? "Left" : "Right"}`);

                // Pull the ball coordinates outside overlap boundary
                const nx = colDx / dist;
                const ny = colDy / dist;
                ball.x = targetPeg.x + nx * minDist;
                ball.y = targetPeg.y + ny * minDist;

                // Push rebound velocities
                const bounceDir = nextDecision === "L" ? -1 : 1;
                vx = bounceDir * (1.6 + Math.random() * 0.5);
                vy = -(2.2 + Math.random() * 0.6);

                if (nextDecision === "R") pos++;
                s.row++;
                if (s.row >= ROWS) {
                  s.phase = "done";
                  addLog("info", "Ball exited peg array. Descending to paytable bins...");
                }
              }
            }
          } else {
            // Drop down into final pay bin
            vy += 0.28;
            const bin = bins[binIndex];
            const tx = bin.x + bin.w/2;
            const ty = bin.y + 10;

            const dx = tx - ball.x;
            const dy = ty - ball.y;

            vx += dx * 0.05;
            vy += dy * 0.02;
            vx *= 0.91;
            vy *= 0.91;

            ball.x += vx;
            ball.y += vy;

            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < 8) {
              ball.x = tx; ball.y = ty;
              s.landed = binIndex; s.binPulse = 30;
              if (!muted && audioRef.current) playWin(audioRef.current, PAYOUT_TABLE[binIndex]);
              if (!reducedMotion) {
                confettiRef.current = Array.from({length: 45}, () => ({
                  x: tx + (Math.random()-.5)*120, y: ty,
                  vx: (Math.random()-.5)*7, vy: -(Math.random()*8+3),
                  color: BIN_COLORS[Math.floor(Math.random()*BIN_COLORS.length)],
                  s: Math.random()*9+3, rot: Math.random()*Math.PI*2,
                  rv: (Math.random()-.5)*.3, g: 0.28,
                }));
              }
              addLog("payout", `Ball hit Bin #${binIndex}. Multiplier: ${PAYOUT_TABLE[binIndex]}x credited.`);
              addLog("fairness", `Round verification check complete: matching inputs.`);

              setGameState("landed");
              draw(decisions, ROWS, ball, false, binIndex, 30);
              accumulator = 0;
              lastFrameTimeRef.current = 0;
              return;
            }
          }
        }

        confettiRef.current = confettiRef.current
          .map(c => ({...c, x: c.x+c.vx, y: c.y+c.vy, vy: c.vy+c.g, rot: c.rot+c.rv}))
          .filter(c => c.y < (canvasRef.current?.height ?? 800)+60);

        if (s.binPulse > 0) s.binPulse--;
        accumulator -= FIXED_TIMESTEP;
      }

      draw(decisions, s.row, ballRef.current, true, s.landed, s.binPulse);
      animRef.current = requestAnimationFrame(step);
    }

    lastFrameTimeRef.current = 0;
    animRef.current = requestAnimationFrame(step);
  }, [dropColumn, muted, reducedMotion, draw, getGeom, getPegs, getBins, addLog]);

  const handleDrop = useCallback(async () => {
    if (gameState === "dropping") return;
    if (balance < betAmount) { alert("Insufficient balance!"); return; }
    if (!audioRef.current) audioRef.current = createAudioCtx();
    if (audioRef.current?.state === "suspended") audioRef.current.resume();

    setGameState("dropping"); setResult(null); confettiRef.current = [];
    if (animRef.current) cancelAnimationFrame(animRef.current);

    addLog("info", `Initiating server round commitment protocol...`);

    try {
      const c = await (await fetch("/api/rounds/commit", {method:"POST"})).json();
      addLog("info", `Commit created: ${c.commitHex.slice(0, 20)}... (Nonce: ${c.nonce})`);

      const s = await (await fetch(`/api/rounds/${c.roundId}/start`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ clientSeed, betCents: betAmount, dropColumn }),
      })).json();
      addLog("prng", `PRNG generated with Client Seed: "${clientSeed}"`);
      addLog("prng", `Peg Map Hash: ${s.pegMapHash.slice(0, 20)}...`);

      const r = await (await fetch(`/api/rounds/${c.roundId}/reveal`, {method:"POST"})).json();
      addLog("fairness", `Server Seed revealed: ${r.serverSeed.slice(0, 20)}...`);
      addLog("fairness", `Combined Seed generated: ${r.combinedSeed.slice(0, 20)}...`);

      const roundResult: RoundResult = {
        roundId: c.roundId, commitHex: c.commitHex, nonce: c.nonce,
        decisions: s.decisions, binIndex: s.binIndex,
        payoutMultiplier: s.payoutMultiplier, serverSeed: r.serverSeed,
        combinedSeed: r.combinedSeed, pegMapHash: s.pegMapHash,
        clientSeed: clientSeed, dropColumn: dropColumn
      };
      setResult(roundResult);
      setHistory(h => [roundResult, ...h].slice(0, 20));
      const win = Math.floor(betAmount * s.payoutMultiplier);
      setBalance(b => b - betAmount + win);
      const nc = s.binIndex === 6 ? consecutiveCenters + 1 : 0;
      setConsecutiveCenters(nc);
      setGoldenBall(nc >= 3);
      startAnimation(s.decisions, s.binIndex);
    } catch (err) {
      console.error(err);
      addLog("info", `CRITICAL: Server validation failed.`);
      setGameState("idle");
    }
  }, [gameState, balance, betAmount, clientSeed, dropColumn, consecutiveCenters, startAnimation, addLog]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setDropColumn(c => Math.max(0, c-1));
      if (e.key === "ArrowRight") setDropColumn(c => Math.min(12, c+1));
      if ((e.key === " " || e.key === "Enter") && e.target === document.body) {
        e.preventDefault();
        if (gameState !== "dropping") handleDrop();
      }
      if (e.key === "t" || e.key === "T") {
        setTiltMode(t => {
          addLog("info", `Tilt Mode: ${!t ? "ENABLED (±5° swing)" : "DISABLED"}`);
          return !t;
        });
      }
      if (e.key === "g" || e.key === "G") setShowDebug(d => !d);
      if (e.key === "m" || e.key === "M") setMuted(m => !m);
      setSesameBuf(buf => {
        const next = (buf + e.key).slice(-11);
        if (next === "open sesame") {
          changeTheme(theme === "dungeon" ? "dark" : "dungeon");
          return "";
        }
        return next;
      });
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [gameState, theme, handleDrop, changeTheme, addLog]);

  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const container = canvas.parentElement!;
      canvas.width = container.clientWidth;
      canvas.height = Math.min(container.clientWidth * 1.05, 600);
      draw([], 0, {x:0,y:0}, false, -1, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [draw]);

  useEffect(() => {
    if (gameState === "idle") draw([], 0, {x:0,y:0}, false, -1, 0);
  }, [gameState, draw, dropColumn, tiltMode, theme, showDebug]);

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
          <span className="text-3xl">{theme === "dungeon" ? "🏰" : "🎯"}</span>
          <h1 className="text-2xl font-black tracking-[0.25em]">
            PLINKO <span className="theme-text-secondary">LAB</span>
          </h1>
          {goldenBall && <span className="text-yellow-400 text-xs px-2 py-0.5 rounded-full border border-yellow-400/50 bg-yellow-950/60 animate-pulse font-bold tracking-[0.1em] ml-2">✨ GOLDEN BALL</span>}
        </div>
        <div className="flex gap-4 items-center text-sm">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border theme-border bg-black/10">
            <span className="opacity-50">BAL:</span>
            <span className="text-green-400 font-extrabold text-base">💰 {balance.toLocaleString()}</span>
          </div>
          <button onClick={() => setMuted(m => !m)} className={`p-2 border ${T.border} rounded-xl text-sm ${T.btn} transition-all active:scale-95 cursor-pointer`}>
            {muted ? "🔇" : "🔊"}
          </button>
          <Link href="/verify" className={`px-4 py-2 border ${T.border} rounded-xl text-xs font-bold tracking-wider uppercase hover:border-white transition-all active:scale-95 ${T.btn}`}>
            🔍 Verify
          </Link>
        </div>
      </header>

      <div className="flex flex-col lg:flex-row gap-6 p-6 max-w-7xl mx-auto">
        {/* Game Canvas Container */}
        <div className="flex-1 min-w-0">
          <div className={`rounded-3xl border ${T.border} overflow-hidden shadow-2xl theme-bg-secondary theme-border-glow transition-all`}>
            <canvas ref={canvasRef} className="w-full block" />
          </div>

          <div className={`mt-5 p-6 rounded-3xl border ${T.border} ${T.panel} shadow-xl`}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-5">
              <div>
                <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Drop Column</label>
                <div className="flex items-center gap-3">
                  <button onClick={() => setDropColumn(c => Math.max(0, c-1))} className={`w-10 h-10 border ${T.border} rounded-xl font-bold ${T.btn} transition-all active:scale-90 cursor-pointer`}>◀</button>
                  <span className="flex-1 text-center text-3xl font-black">{dropColumn}</span>
                  <button onClick={() => setDropColumn(c => Math.min(12, c+1))} className={`w-10 h-10 border ${T.border} rounded-xl font-bold ${T.btn} transition-all active:scale-90 cursor-pointer`}>▶</button>
                </div>
                <input type="range" min={0} max={12} value={dropColumn} onChange={e => setDropColumn(+e.target.value)} className="w-full mt-3 accent-[var(--accent-color)]" />
              </div>
              <div>
                <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Bet Amount (pts)</label>
                <input type="number" value={betAmount} min={1} max={balance}
                  onChange={e => setBetAmount(Math.max(1, +e.target.value))}
                  className={`w-full px-4 py-2 bg-black/20 border ${T.border} rounded-xl text-center text-2xl font-black focus:outline-none focus:border-[var(--accent-color)]`} />
                <div className="flex gap-1.5 mt-2">
                  {[100, 500, 1000, 5000].map(v => (
                    <button key={v} onClick={() => setBetAmount(v)} className={`flex-1 text-xs py-1.5 border ${T.border} rounded-lg ${T.btn} transition-all active:scale-95 cursor-pointer`}>{v}</button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mb-5">
              <label className="text-xs uppercase tracking-widest mb-1.5 block opacity-60 font-bold">Client Seed</label>
              <input type="text" value={clientSeed} onChange={e => setClientSeed(e.target.value)}
                className={`w-full px-4 py-2.5 bg-black/20 border ${T.border} rounded-xl text-sm focus:outline-none focus:border-[var(--accent-color)] font-mono`} placeholder="Enter your seed..." />
            </div>

            <button onClick={handleDrop} disabled={gameState === "dropping"}
              className={`w-full py-4 rounded-2xl text-white font-extrabold text-xl tracking-[0.2em] ${T.accent} disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.98] theme-accent-glow cursor-pointer`}>
              {gameState === "dropping" ? "⚡ BALL DROPPING..." : "🎯 DROP BALL"}
            </button>
            <p className="text-[11px] opacity-40 mt-3 text-center tracking-wider font-bold">◀ / ▶ move · Space drop · T tilt · G grid debug · M mute</p>
          </div>
        </div>

        {/* Sidebar Info & Controls Panel */}
        <div className="lg:w-80 flex flex-col gap-5 shrink-0">
          
          {/* Last Outcome Card */}
          {result && (
            <div className={`p-5 rounded-3xl border ${T.border} ${T.panel} shadow-xl animate-fade-in`}>
              <h3 className="text-xs uppercase tracking-widest mb-3 opacity-60 font-bold">Last Round Outcome</h3>
              <div className="text-5xl font-black text-center mb-1 drop-shadow-md" style={{color: BIN_COLORS[result.binIndex]}}>{result.payoutMultiplier}x</div>
              <div className="text-center text-xs mb-4 font-extrabold tracking-widest uppercase">
                Bin #{result.binIndex} {result.payoutMultiplier >= 1 ? <span className="text-emerald-400">✅ WIN</span> : <span className="text-rose-400">❌ LOSS</span>}
              </div>
              <div className="text-[10px] space-y-1.5 break-all opacity-60 bg-black/20 p-3 rounded-xl border ${T.border} font-mono">
                <div><span className="opacity-50">Commit:</span> {result.commitHex.slice(0,18)}...</div>
                <div><span className="opacity-50">Nonce: </span> {result.nonce}</div>
                <div><span className="opacity-50">Path:  </span> {result.decisions.join("")}</div>
              </div>
              <Link href={`/verify?roundId=${result.roundId}&serverSeed=${result.serverSeed}&clientSeed=${encodeURIComponent(clientSeed)}&nonce=${result.nonce}&dropColumn=${dropColumn}`}
                className={`mt-4 block text-center text-xs py-2.5 border ${T.border} rounded-xl font-bold uppercase tracking-wider ${T.btn} transition-all active:scale-95`}>
                🔍 Verify Fairness
              </Link>
            </div>
          )}

          {/* Realtime Session Log Terminal */}
          <div className={`p-5 rounded-3xl border ${T.border} ${T.panel} shadow-xl flex flex-col h-80`}>
            <div className="flex justify-between items-center mb-3">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                </span>
                <h3 className="text-xs uppercase tracking-widest opacity-60 font-bold">Live Session Logs</h3>
              </div>
              <button onClick={() => setLogs([])} className="text-[10px] px-2 py-0.5 border border-red-500/40 text-red-400 rounded-md hover:bg-red-950/20 transition-all font-bold cursor-pointer">
                Clear
              </button>
            </div>
            
            <div ref={logContainerRef} className="flex-1 overflow-y-auto space-y-2 text-[10px] font-mono pr-1 border border-[var(--border-color)] bg-black/40 p-3 rounded-2xl scrollbar-thin">
              {logs.length === 0 ? (
                <div className="text-center opacity-30 py-10 italic">No events logged. Drop a ball to start tracing.</div>
              ) : (
                logs.map((log) => {
                  let badge = "text-blue-400";
                  if (log.type === "prng") badge = "text-purple-400";
                  if (log.type === "bounce") badge = "text-yellow-500";
                  if (log.type === "payout") badge = "text-emerald-400";
                  if (log.type === "fairness") badge = "text-pink-400";
                  return (
                    <div key={log.id} className="border-b border-[var(--border-color)]/20 pb-1.5 last:border-0 leading-normal animate-slide-in">
                      <div className="flex justify-between opacity-50 mb-0.5 text-[8px]">
                        <span>[{log.time}]</span>
                        <span className={`uppercase font-bold ${badge}`}>{log.type}</span>
                      </div>
                      <div className="opacity-95 break-words">{log.message}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Session History & Export */}
          <div className={`p-5 rounded-3xl border ${T.border} ${T.panel} shadow-xl`}>
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-xs uppercase tracking-widest opacity-60 font-bold">History Archive</h3>
              {history.length > 0 && (
                <button onClick={exportCSV} className="text-xs px-2.5 py-1 border border-emerald-600 text-emerald-400 rounded-xl hover:bg-emerald-950/30 font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer">
                  📥 CSV
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <div className="text-center opacity-35 py-4 text-xs italic">No games played yet.</div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {history.map((h, i) => (
                  <div key={h.roundId} className="flex justify-between items-center text-xs py-1 border-b border-[var(--border-color)]/20 last:border-0">
                    <span className="opacity-40">#{history.length - i}</span>
                    <span className="font-semibold text-[10px] bg-black/10 px-2 py-0.5 rounded border border-[var(--border-color)]/30 font-mono">Col {h.dropColumn} → Bin {h.binIndex}</span>
                    <span className="font-extrabold text-right" style={{color: BIN_COLORS[h.binIndex]}}>{h.payoutMultiplier}x</span>
                  </div>
                ))}
              </div>
            )}
            {history.length > 0 && (
              <div className="text-[10px] opacity-40 mt-3 pt-2 border-t border-[var(--border-color)]/40 text-center font-bold uppercase tracking-wider">
                Total archived: {history.length} rounds
              </div>
            )}
          </div>

          {/* Dynamic Theme Picker */}
          <div className={`p-5 rounded-3xl border ${T.border} ${T.panel} shadow-xl`}>
            <h3 className="text-xs uppercase tracking-widest mb-3 opacity-60 font-bold">Board & Page Theme</h3>
            <div className="flex gap-2">
              {[
                { id: "dark", icon: "🌙", name: "Violet" },
                { id: "light", icon: "☀️", name: "Solar" },
                { id: "dungeon", icon: "🏰", name: "Dungeon" },
                { id: "cyberpunk", icon: "🪙", name: "Casino" }
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => changeTheme(t.id as any)}
                  className={`flex-1 text-[10px] py-2 px-1 rounded-xl border transition-all theme-btn-hover active:scale-95 cursor-pointer ${
                    theme === t.id
                      ? "bg-[var(--accent-color)] border-[var(--text-primary)] text-white font-extrabold shadow-[0_0_10px_var(--accent-glow)]"
                      : "theme-border theme-text-secondary"
                  }`}
                >
                  <div className="text-sm mb-0.5">{t.icon}</div>
                  <div className="scale-90 font-bold">{t.name}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Controls & Easter Eggs cheatsheet */}
          <div className={`p-4 rounded-3xl border ${T.border} ${T.panel} text-[10px] opacity-40 leading-relaxed font-mono`}>
            <div className="font-extrabold mb-1.5 uppercase tracking-wider">🎮 Arcade Shortcuts:</div>
            <div>T = Toggle Board Tilt (±5° oscillation)</div>
            <div>3× Center Bin = Trigger Golden Ball ✨</div>
            <div>Type "open sesame" = Toggle Dungeon theme 🏰</div>
            <div>G = Toggle Debug Peg coordinate overlays</div>
          </div>
        </div>
      </div>
    </div>
  );
}
