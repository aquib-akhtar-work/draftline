import "server-only";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DraftPick } from "@/domain/types";

export interface StoredSession {
  id: string;
  teamName: string;
  notes: string;
  picks: DraftPick[];
  updatedAt: string;
}

export class DraftStore {
  private readonly db: DatabaseSync;

  constructor(path = process.env.DRAFT_DB_PATH ?? join(process.cwd(), "data", "draftline.db")) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS draft_sessions (
        id TEXT PRIMARY KEY,
        team_name TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS draft_picks (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES draft_sessions(id) ON DELETE CASCADE,
        overall_pick INTEGER NOT NULL,
        round_number INTEGER NOT NULL,
        manager_id TEXT NOT NULL,
        player_id TEXT NOT NULL,
        player_name TEXT NOT NULL,
        position TEXT NOT NULL,
        source TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        UNIQUE(session_id, overall_pick),
        UNIQUE(session_id, player_id)
      );
    `);
  }

  getSession(id: string): StoredSession | null {
    const session = this.db.prepare("SELECT id, team_name, notes, updated_at FROM draft_sessions WHERE id = ?").get(id) as { id: string; team_name: string; notes: string; updated_at: string } | undefined;
    if (!session) return null;
    const picks = this.db.prepare("SELECT id, overall_pick, round_number, manager_id, player_id, player_name, position, source, recorded_at FROM draft_picks WHERE session_id = ? ORDER BY overall_pick").all(id) as Array<Record<string, string | number>>;
    return {
      id: session.id,
      teamName: session.team_name,
      notes: session.notes,
      updatedAt: session.updated_at,
      picks: picks.map((pick) => ({
        id: String(pick.id), overall: Number(pick.overall_pick), round: Number(pick.round_number),
        managerId: String(pick.manager_id), playerId: String(pick.player_id), playerName: String(pick.player_name),
        position: String(pick.position) as DraftPick["position"], source: String(pick.source) as DraftPick["source"], recordedAt: String(pick.recorded_at),
      })),
    };
  }

  saveSession(session: Omit<StoredSession, "updatedAt">): StoredSession {
    const updatedAt = new Date().toISOString();
    this.db.prepare("BEGIN IMMEDIATE").run();
    try {
      this.db.prepare(`INSERT INTO draft_sessions (id, team_name, notes, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET team_name = excluded.team_name, notes = excluded.notes, updated_at = excluded.updated_at`)
        .run(session.id, session.teamName, session.notes, updatedAt);
      this.db.prepare("DELETE FROM draft_picks WHERE session_id = ?").run(session.id);
      const insert = this.db.prepare(`INSERT INTO draft_picks
        (id, session_id, overall_pick, round_number, manager_id, player_id, player_name, position, source, recorded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const pick of session.picks) insert.run(pick.id, session.id, pick.overall, pick.round, pick.managerId, pick.playerId, pick.playerName, pick.position, pick.source, pick.recordedAt);
      this.db.prepare("COMMIT").run();
    } catch (error) {
      this.db.prepare("ROLLBACK").run();
      throw error;
    }
    return { ...session, updatedAt };
  }
}
