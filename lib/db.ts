import path from "path";
import fs from "fs";
import { createRequire } from "module";

const require = createRequire(import.meta.url);

// Lazy-load sql.js
let _db: any = null;

const DB_PATH = path.join(process.cwd(), "dev.db");

function getDB() {
  if (_db) return _db;

  const initSqlJs = require("sql.js");
  // sql.js is sync when called without config in Node
  // We'll use a synchronous wrapper
  throw new Error("Use getDBAsync instead");
}

let _dbInstance: any = null;
let _initPromise: Promise<any> | null = null;

export async function getDBAsync(): Promise<any> {
  if (_dbInstance) return _dbInstance;
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    const initSqlJs = require("sql.js");
    const SQL = await initSqlJs();

    let db: any;
    if (fs.existsSync(DB_PATH)) {
      const fileBuffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }

    // Create table
    db.run(`
      CREATE TABLE IF NOT EXISTS rounds (
        id TEXT PRIMARY KEY,
        createdAt TEXT NOT NULL,
        status TEXT NOT NULL,
        nonce TEXT NOT NULL,
        commitHex TEXT NOT NULL,
        serverSeed TEXT,
        clientSeed TEXT NOT NULL DEFAULT '',
        combinedSeed TEXT NOT NULL DEFAULT '',
        pegMapHash TEXT NOT NULL DEFAULT '',
        rows INTEGER NOT NULL DEFAULT 12,
        dropColumn INTEGER NOT NULL DEFAULT 6,
        binIndex INTEGER NOT NULL DEFAULT 0,
        payoutMultiplier REAL NOT NULL DEFAULT 1.0,
        betCents INTEGER NOT NULL DEFAULT 100,
        pathJson TEXT NOT NULL DEFAULT '[]',
        revealedAt TEXT
      )
    `);

    _dbInstance = db;
    return db;
  })();

  return _initPromise;
}

export function saveDB() {
  if (!_dbInstance) return;
  const data = _dbInstance.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

// ─── Round CRUD ──────────────────────────────────────────────────────────────

export async function createRound(data: {
  id: string;
  nonce: string;
  commitHex: string;
  serverSeed: string;
}) {
  const db = await getDBAsync();
  db.run(
    `INSERT INTO rounds (id, createdAt, status, nonce, commitHex, serverSeed)
     VALUES (?, ?, 'CREATED', ?, ?, ?)`,
    [data.id, new Date().toISOString(), data.nonce, data.commitHex, data.serverSeed]
  );
  saveDB();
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
  const db = await getDBAsync();
  db.run(
    `UPDATE rounds SET
      status='STARTED',
      clientSeed=?,
      combinedSeed=?,
      pegMapHash=?,
      dropColumn=?,
      binIndex=?,
      payoutMultiplier=?,
      betCents=?,
      pathJson=?
     WHERE id=?`,
    [
      data.clientSeed,
      data.combinedSeed,
      data.pegMapHash,
      data.dropColumn,
      data.binIndex,
      data.payoutMultiplier,
      data.betCents,
      data.pathJson,
      id,
    ]
  );
  saveDB();
}

export async function revealRound(id: string) {
  const db = await getDBAsync();
  const round = await getRound(id);
  if (!round) return null;
  db.run(
    `UPDATE rounds SET status='REVEALED', revealedAt=? WHERE id=?`,
    [new Date().toISOString(), id]
  );
  saveDB();
  return getRound(id);
}

export async function getRound(id: string) {
  const db = await getDBAsync();
  const stmt = db.prepare(`SELECT * FROM rounds WHERE id=?`);
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    if (row.status !== "REVEALED") {
      row.serverSeed = null;
    }
    return row;
  }
  stmt.free();
  return null;
}

export async function getRecentRounds(limit = 20) {
  const db = await getDBAsync();
  const results: any[] = [];
  const stmt = db.prepare(
    `SELECT * FROM rounds ORDER BY createdAt DESC LIMIT ?`
  );
  stmt.bind([limit]);
  while (stmt.step()) {
    const row = stmt.getAsObject();
    if (row.status !== "REVEALED") {
      row.serverSeed = null;
    }
    results.push(row);
  }
  stmt.free();
  return results;
}
