import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DEFAULT_DB = join(process.cwd(), "data", "draftline.db");
const DEFAULT_KEY = join(process.cwd(), "data", ".session-key");

export const OPENAI_MODEL = "gpt-5.6-sol";

export class OpenAIConnectionStore {
  private readonly db: DatabaseSync;
  private readonly key: Buffer;

  constructor(dbPath = DEFAULT_DB, keyPath = DEFAULT_KEY) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.key = loadOrCreateKey(keyPath);
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS openai_connections (
        owner_session_id TEXT PRIMARY KEY,
        encrypted_api_key TEXT NOT NULL,
        model TEXT NOT NULL,
        connected_at TEXT NOT NULL,
        last_used_at TEXT
      );
    `);
  }

  save(ownerSessionId: string, apiKey: string): void {
    this.db.prepare(`INSERT INTO openai_connections (owner_session_id, encrypted_api_key, model, connected_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(owner_session_id) DO UPDATE SET encrypted_api_key = excluded.encrypted_api_key, model = excluded.model, connected_at = excluded.connected_at`)
      .run(ownerSessionId, encrypt(apiKey, this.key), OPENAI_MODEL, new Date().toISOString());
  }

  get(ownerSessionId: string): { apiKey: string; model: string; connectedAt: string } | null {
    const row = this.db.prepare("SELECT encrypted_api_key, model, connected_at FROM openai_connections WHERE owner_session_id = ?")
      .get(ownerSessionId) as { encrypted_api_key: string; model: string; connected_at: string } | undefined;
    return row ? { apiKey: decrypt(row.encrypted_api_key, this.key), model: row.model, connectedAt: row.connected_at } : null;
  }

  touch(ownerSessionId: string): void {
    this.db.prepare("UPDATE openai_connections SET last_used_at = ? WHERE owner_session_id = ?")
      .run(new Date().toISOString(), ownerSessionId);
  }

  delete(ownerSessionId: string): void {
    this.db.prepare("DELETE FROM openai_connections WHERE owner_session_id = ?").run(ownerSessionId);
  }
}

function loadOrCreateKey(path: string): Buffer {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600, flag: "wx" });
  const key = readFileSync(path);
  if (key.length !== 32) throw new Error("The generated encryption key is invalid.");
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
  if (parts.length !== 3) throw new Error("The stored OpenAI connection is invalid.");
  const [iv, tag, encrypted] = parts.map((item) => Buffer.from(item, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
