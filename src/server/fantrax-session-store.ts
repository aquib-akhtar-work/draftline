import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { FantraxLeagueSummary } from "@/providers/fantrax";

const DEFAULT_DB = join(process.cwd(), "data", "draftline.db");
const DEFAULT_KEY = join(process.cwd(), "data", ".session-key");

export interface FantraxSession {
  id: string;
  userSecretId: string;
  leagues: FantraxLeagueSummary[];
  selectedLeagueId?: string;
  createdAt: string;
  updatedAt: string;
}

export class FantraxSessionStore {
  private readonly db: DatabaseSync;
  private readonly key: Buffer;

  constructor(dbPath = DEFAULT_DB, keyPath = DEFAULT_KEY) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.key = loadOrCreateKey(keyPath);
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS fantrax_sessions (
        id TEXT PRIMARY KEY,
        encrypted_secret TEXT NOT NULL,
        leagues_json TEXT NOT NULL,
        selected_league_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  create(userSecretId: string, leagues: FantraxLeagueSummary[]): FantraxSession {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO fantrax_sessions
      (id, encrypted_secret, leagues_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
      .run(id, encrypt(userSecretId, this.key), JSON.stringify(leagues), now, now);
    return { id, userSecretId, leagues, createdAt: now, updatedAt: now };
  }

  get(id: string): FantraxSession | null {
    const row = this.db.prepare("SELECT * FROM fantrax_sessions WHERE id = ?").get(id) as Record<string, string | null> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      userSecretId: decrypt(String(row.encrypted_secret), this.key),
      leagues: JSON.parse(String(row.leagues_json)) as FantraxLeagueSummary[],
      selectedLeagueId: row.selected_league_id ? String(row.selected_league_id) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  selectLeague(id: string, leagueId: string): void {
    this.db.prepare("UPDATE fantrax_sessions SET selected_league_id = ?, updated_at = ? WHERE id = ?")
      .run(leagueId, new Date().toISOString(), id);
  }

  delete(id: string): void {
    this.db.prepare("DELETE FROM fantrax_sessions WHERE id = ?").run(id);
  }
}

function loadOrCreateKey(path: string): Buffer {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600, flag: "wx" });
  const key = readFileSync(path);
  if (key.length !== 32) throw new Error("The generated Fantrax session key is invalid.");
  return key;
}

function encrypt(value: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((item) => item.toString("base64url")).join(".");
}

function decrypt(value: string, key: Buffer): string {
  const parts = value.split(".");
  if (parts.length !== 3) throw new Error("The stored Fantrax session is invalid.");
  const [iv, tag, encrypted] = parts.map((item) => Buffer.from(item, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
