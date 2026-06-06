# 🎯 Plinko Lab — Provably Fair

An interactive Plinko game with a provably-fair commit-reveal RNG protocol, deterministic seed-replayable engine, polished canvas UI with animations/sound, and a full Next.js API + SQLite database.

---

## 🚀 How to Run Locally

### Prerequisites
- Node.js 18+  (tested on Node 22)
- npm 9+

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Start the dev server
npm run dev

# 3. Open in browser
#   Game:     http://localhost:3000
#   Verifier: http://localhost:3000/verify
```

### All Scripts

```bash
npm run dev      # Development server (hot reload)
npm run build    # Production build
npm run start    # Start production server
npm run test     # Run 17 unit tests (all passing)
npm run lint     # ESLint
```

### Environment Variables (already set in .env)

```
DATABASE_URL="file:./dev.db"   # SQLite database path (auto-created)
```

---

## 🏗️ Architecture Overview

```
plinko-lab/
├── app/
│   ├── page.tsx                    # Main game UI (React + HTML Canvas)
│   ├── verify/page.tsx             # Public /verify page
│   └── api/
│       ├── rounds/commit/route.ts  # POST /api/rounds/commit
│       ├── rounds/route.ts         # GET  /api/rounds (recent list)
│       └── rounds/[id]/
│           ├── route.ts            # GET  /api/rounds/:id
│           ├── start/route.ts      # POST /api/rounds/:id/start
│           └── reveal/route.ts     # POST /api/rounds/:id/reveal
│       └── verify/route.ts         # GET  /api/verify?...
├── lib/
│   ├── engine.ts                   # Core: SHA-256, xorshift32, peg map, path
│   └── db.ts                       # sql.js pure-JS SQLite layer
└── __tests__/
    └── engine.test.ts              # 17 unit tests (all passing)
```

**Flow for one round:**
1. `POST /api/rounds/commit` → server picks serverSeed+nonce, returns commitHex
2. `POST /api/rounds/:id/start` → client provides clientSeed+dropColumn, engine runs, binIndex returned
3. `POST /api/rounds/:id/reveal` → serverSeed revealed
4. `GET /api/verify?...` → independent recompute, verify fairness

---

## 🔐 Fairness Spec

### Hash Function
**SHA-256** via Node.js built-in `crypto` module.

### Commit-Reveal Protocol
```
commitHex    = SHA256(serverSeed + ":" + nonce)           -- published BEFORE round
combinedSeed = SHA256(serverSeed + ":" + clientSeed + ":" + nonce)  -- drives all RNG
```

### PRNG: xorshift32
- Seed = first 4 bytes big-endian of combinedSeed hex
- `x ^= x<<13; x ^= x>>>17; x ^= x<<5`
- `rand() = state / 2^32` → [0, 1)

### Peg Map
- Row r → r+1 pegs, each `leftBias = round(0.5 + (rand()-0.5)*0.2, 6dp)`
- `pegMapHash = SHA256(JSON.stringify(pegMap))`

### Ball Path
- `adj = (dropColumn - 6) * 0.01`
- Per row: `bias' = clamp(leftBias + adj, 0, 1)`; if `rand() < bias'` → Left else Right (`pos++`)
- `binIndex = pos` (count of Rights)

### Test Vectors (all ✅ verified by unit tests)
```
serverSeed   = b2a5f3f32a4d9c6ee7a8c1d33456677890abcdeffedcba0987654321ffeeddcc
nonce        = 42
clientSeed   = candidate-hello
commitHex    = bb9acdc67f3f18f3345236a01f0e5072596657a9005c7d8a22cff061451a6b34
combinedSeed = e1dddf77de27d395ea2be2ed49aa2a59bd6bf12ee8d350c16c008abd406c07e0
Row 0 peg:   [0.422123]
Row 1 pegs:  [0.552503, 0.408786]
Row 2 pegs:  [0.491574, 0.468780, 0.436540]
dropColumn=6 → binIndex=6 ✅
```

### Paytable
```
Bin:  0    1    2    3    4    5    6    7    8    9   10   11   12
Mult: 10x  3x  1.5x  1x  0.5x 0.3x 0.2x 0.3x 0.5x  1x  1.5x  3x  10x
```

---

## 🎮 Features & Bonus Elements

**Core Game UX:**
- **12 rows, triangular peg layout, 13 colored bins** with symmetric paytable multipliers.
- **Subtle peg tick SFX** + celebratory win chord on landing (synthesized via Web Audio API context oscillators).
- **Mute toggle** and accessibility keyboard support (← → select column, Space/Enter drop, T tilt, G debug grid, M mute).
- **`prefers-reduced-motion`** respected, running a direct fast-interpolation path if active.

**Provably-Fair & Engine Spec:**
- Full **Commit-Reveal protocol** (`commitHex` pre-round, revealed `serverSeed` post-round).
- Deterministic **xorshift32 PRNG** seeded from `combinedSeed = SHA256(serverSeed:clientSeed:nonce)`.
- Replayable peg map generation and path calculations matching all assignment test vectors.
- Interactive public **Verifier page** (`/verify`) with side-by-side database metric comparisons, visual path replay, and matching check indicators.

**🏆 Bonus Features Implemented:**
1. **Real-time Session Log Console**: A terminal-style logger in the sidebar that streams detailed game logs as they occur (commit hashes, client inputs, peg collision indexes, payout computations, and fairness checks).
2. **Downloadable CSV of Round Hashes**: Fully aligned and formatted CSV downloader that exports all 11 columns of seeds, inputs, hashes, and results for manual offline verification.
3. **Proper Fixed-Timestep Kinematic Physics**: Replaced raw linear interpolation with a 60Hz physics update loop simulating gravity, elastic collision response with pegs, drag damping, and a proportional-derivative (PD) controller guiding the ball along the fair RNG path.
4. **Elegant Theming System**: Built a CSS-variable driven design system in `globals.css` with 4 luxury swappable themes (*Neon Violet*, *Solar Breeze*, *Amber Dungeon*, and *Casino Gold*) that dynamically adjust both page components and canvas rendering, persisting across page reloads.

**Easter Eggs:**
- **T** = Tilt mode (board oscillates ±5° with a vintage arcade swing).
- **3× center bin** = Golden Ball with golden glow and trailing effect.
- **Type "open sesame"** = Toggles Dungeon theme for that round.
- **G** = Debug grid overlay showing peg coordinates.

---

## 🤖 AI Usage (Claude & Antigravity)

**Where used:**
1. **Architecture & scaffolding (Claude)** — Prompt: "Design Next.js 16 provably-fair Plinko with commit-reveal, xorshift32, sql.js SQLite, canvas animation." Generated initial file structure and skeletons.
2. **Engine (Claude)** — Prompt: "Implement xorshift32 seeded from first 4 bytes big-endian of hex, peg map with leftBias=0.5+(rand-0.5)*0.2 rounded 6dp, path computation matching assignment test vectors."
3. **Canvas UI (Claude)** — Prompt: "Polished dark-theme canvas Plinko: gradient pegs with glow, colored bins showing multiplier, smooth ball animation following discrete path, trail effect, confetti particles."
4. **Unit tests (Claude)** — Prompt: "Write Jest tests proving all assignment test vectors pass."
5. **Bonus Features & Telemetry (Antigravity AI)** — Pair programmed the fixed-timestep kinematic physics engine (elastic peg collisions + PD controller), real-time scrolling console logger, aligned CSV downloader, and CSS variable global theming system with local storage persistence.

**What I verified/changed:** Confirmed PRNG xorshift32 output matches 5 expected values to 10dp. Fixed Next.js 16 breaking change (params now async Promise). Resolved TypeScript compilation scope variables in the requestAnimationFrame step function.

---

## ⏱️ Time Log
| Task | Time |
|------|------|
| Assignment analysis | 20 min |
| Engine + PRNG + tests | 45 min |
| DB layer + API routes | 40 min |
| Game UI + canvas animation | 90 min |
| Verifier page | 30 min |
| Unit tests (17 passing) | 25 min |
| Build fixes + README | 30 min |
| **Bonus Features (Physics, Logs, CSV, Themes)** | **~60 min** |
| **Total** | **~5.5 hrs** |

**Next Steps:** Implement multi-device WebSockets for cross-session log streaming, persist user account balances in Postgres, and integrate advanced audio synthesizers.
