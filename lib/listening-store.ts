import Database from "better-sqlite3";
import { Pool } from "pg";
import { getDatabasePath } from "./storage-paths";
import type { Session, Segment, Summary } from "./listening";
import type { AnalysisResult } from "./types";
import type { Piece } from "./segment";
import { randomUUID } from "node:crypto";
import { wordDiff } from "./word-diff";

const fields =
  'id,title,status,created_at AS "createdAt",duration_ms AS "durationMs",current_index AS "currentIndex"';
const segmentFields =
  'id,idx,text,start_ms AS "startMs",end_ms AS "endMs",timings,accepted';
type StoredSegment = Segment & {
  timings: string | null;
  accepted: number | boolean;
};
function decode({ timings, accepted, ...piece }: StoredSegment): Segment {
  const passed = !!accepted;
  return timings
    ? { ...piece, passed, words: JSON.parse(timings) }
    : { ...piece, passed };
}
const owned =
  "SELECT id FROM listening_sessions WHERE user_id=? AND status='active'";
export class ListeningStore {
  private ready?: Promise<void>;
  constructor(private db: Database.Database | Pool) {}
  private async init() {
    const ddl = `
 CREATE TABLE IF NOT EXISTS listening_sessions(
 id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),title TEXT NOT NULL,
 audio_data ${this.db instanceof Pool ? "BYTEA" : "BLOB"},audio_mime TEXT NOT NULL,duration_ms INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed')),current_index INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,completed_at TEXT);
 CREATE INDEX IF NOT EXISTS listening_history ON listening_sessions(user_id,created_at);
 CREATE TABLE IF NOT EXISTS listening_segments(
 id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES listening_sessions(id) ON DELETE CASCADE,
 idx INTEGER NOT NULL,text TEXT NOT NULL,start_ms INTEGER NOT NULL,end_ms INTEGER NOT NULL, UNIQUE(session_id,idx));
 CREATE TABLE IF NOT EXISTS repeat_attempts(
 id TEXT PRIMARY KEY,segment_id TEXT NOT NULL REFERENCES listening_segments(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 stt_text TEXT NOT NULL);`;
    if (this.db instanceof Pool) {
      await this.db.query(
        ddl +
          `
        ALTER TABLE listening_segments ADD COLUMN IF NOT EXISTS timings TEXT,
          ADD COLUMN IF NOT EXISTS analysis TEXT,
          ADD COLUMN IF NOT EXISTS accepted INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE repeat_attempts ADD COLUMN IF NOT EXISTS passed INTEGER NOT NULL DEFAULT 0;`,
      );
    } else {
      const db = this.db;
      db.transaction(() => {
        db.exec(ddl);
        const fields = db.pragma("table_info(listening_segments)") as {
          name: string;
        }[];
        for (const column of ["timings", "analysis"])
          if (!fields.some((f) => f.name === column))
            db.exec(
              "ALTER TABLE listening_segments ADD COLUMN " + column + " TEXT",
            );
        if (!fields.some((f) => f.name === "accepted"))
          db.exec(
            "ALTER TABLE listening_segments ADD COLUMN accepted INTEGER NOT NULL DEFAULT 0",
          );
        const attempts = db.pragma("table_info(repeat_attempts)") as {
          name: string;
        }[];
        if (!attempts.some((f) => f.name === "passed"))
          db.exec(
            "ALTER TABLE repeat_attempts ADD COLUMN passed INTEGER NOT NULL DEFAULT 0",
          );
      }).immediate();
    }
  }
  private async rows<T>(sql: string, ...args: unknown[]): Promise<T[]> {
    await (this.ready ??= this.init().catch((e) => {
      this.ready = undefined;
      throw e;
    }));
    if (this.db instanceof Pool) {
      let n = 0;
      return (
        await this.db.query<T>(
          sql.replace(/\?/g, () => "$" + ++n),
          args,
        )
      ).rows;
    }
    return this.db.prepare(sql).all(...args) as T[];
  }
  async create(
    user: number,
    title: string,
    data: Buffer,
    mime: string,
    pieces: Piece[],
  ) {
    const id = randomUUID(),
      createdAt = new Date().toISOString(),
      durationMs = pieces.at(-1)!.endMs;
    const segments = pieces.map((p, idx) => ({ ...p, idx, id: randomUUID() }));
    const insert =
      "INSERT INTO listening_sessions(id,user_id,title,audio_data,audio_mime,duration_ms,created_at) VALUES(?,?,?,?,?,?,?)";
    const args = [id, user, title, data, mime, durationMs, createdAt];
    const columns =
      "INSERT INTO listening_segments(id,session_id,idx,text,start_ms,end_ms,timings)";
    if (this.db instanceof Pool) {
      await this.rows(
        `WITH added AS (${insert} RETURNING id)
 ${columns} SELECT s.id,added.id,s.idx,s.text,s."startMs",s."endMs",s.words::text FROM added CROSS JOIN
 jsonb_to_recordset(?::jsonb) AS s(id text,idx int,text text,"startMs" int,"endMs" int,words jsonb)`,
        ...args,
        JSON.stringify(segments),
      );
    } else {
      const db = this.db;
      await (this.ready ??= this.init());
      db.transaction(() => {
        db.prepare(insert).run(...args);
        const add = db.prepare(columns + " VALUES(?,?,?,?,?,?,?)");
        for (const s of segments)
          add.run(
            s.id,
            id,
            s.idx,
            s.text,
            s.startMs,
            s.endMs,
            JSON.stringify(s.words) ?? null,
          );
      })();
    }
    return {
      session: {
        id,
        title,
        createdAt,
        durationMs,
        currentIndex: 0,
        status: "active",
      },
      segments,
    };
  }
  async remove(user: number, id: string) {
    // Foreign keys cascade to the segments and their attempts.
    const [deleted] = await this.rows<{ id: string }>(
      "DELETE FROM listening_sessions WHERE id=? AND user_id=? RETURNING id",
      id,
      user,
    );
    return deleted;
  }
  list(user: number) {
    return this.rows<Summary>(
      `SELECT id,title,status,created_at AS "createdAt",
 CAST((SELECT count(*) FROM listening_segments WHERE session_id=l.id) AS INTEGER) AS "segmentCount",
 CAST((SELECT count(*) FROM listening_segments s WHERE s.session_id=l.id AND (s.accepted=1 OR EXISTS(SELECT 1 FROM repeat_attempts r WHERE r.segment_id=s.id AND r.passed=1))) AS INTEGER) AS "passedCount"
 FROM listening_sessions l WHERE user_id=? ORDER BY created_at DESC`,
      user,
    );
  }
  async get(user: number, id: string) {
    const [session] = await this.rows<Session>(
      `SELECT ${fields} FROM listening_sessions WHERE user_id=? AND id=?`,
      user,
      id,
    );
    if (!session) return;
    const filter =
      "session_id IN (SELECT id FROM listening_sessions WHERE user_id=? AND id=?)";
    const segments = await this.rows<StoredSegment>(
      `SELECT ${segmentFields} FROM listening_segments WHERE ${filter} ORDER BY idx`,
      user,
      id,
    );
    const passes = await this.rows<{ segment_id: string; stt_text: string }>(
      `SELECT segment_id,stt_text FROM repeat_attempts WHERE user_id=? AND passed=1 AND segment_id IN (SELECT id FROM listening_segments WHERE ${filter}) ORDER BY created_at`,
      user,
      user,
      id,
    );
    const passed = new Map(passes.map((p) => [p.segment_id, p.stt_text]));
    const [{ n }] = await this.rows<{ n: number }>(
      `SELECT count(*) n FROM repeat_attempts WHERE user_id=? AND segment_id IN (SELECT id FROM listening_segments WHERE ${filter})`,
      user,
      user,
      id,
    );
    return {
      session,
      segments: segments.map((s) => {
        const piece = decode(s),
          passedText = passed.get(s.id);
        return { ...piece, passedText, passed: piece.passed || !!passedText };
      }),
      attemptCounts: { repeat: Number(n) },
    };
  }
  async update(user: number, id: string, index: number | null) {
    const set =
      index === null
        ? "status='completed',audio_data=NULL,completed_at=?"
        : "current_index=?";
    const guard =
      index === null
        ? ""
        : " AND current_index<=? AND EXISTS(SELECT 1 FROM listening_segments WHERE session_id=listening_sessions.id AND idx=?)";
    return (
      await this.rows<Session>(
        `UPDATE listening_sessions SET ${set} WHERE user_id=? AND id=? AND status='active'${guard} RETURNING ${fields}`,
        index ?? new Date().toISOString(),
        user,
        id,
        // Moving back is only possible by resetting the session.
        ...(index === null ? [] : [index, index]),
      )
    )[0];
  }
  async audio(user: number, id: string) {
    return (
      await this.rows<{ audio_data: Buffer | null; audio_mime: string }>(
        "SELECT audio_data,audio_mime FROM listening_sessions WHERE user_id=? AND id=?",
        user,
        id,
      )
    )[0];
  }
  async segment(user: number, id: string, text?: string) {
    const where = `WHERE id=? AND session_id IN (${owned})`;
    const row = (
      await (text === undefined
        ? this.rows<StoredSegment>(
            `SELECT ${segmentFields} FROM listening_segments ${where}`,
            id,
            user,
          )
        : this.rows<StoredSegment>(
            `UPDATE listening_segments SET text=?,timings=NULL,analysis=NULL ${where} RETURNING ${segmentFields}`,
            text,
            id,
            user,
          ))
    )[0];
    if (!row) return;
    const piece = decode(row);
    if (text === undefined) return piece;
    // The reference changed, so judge earlier repeats against the new text.
    const attempts = await this.rows<{ id: string; stt_text: string }>(
      "SELECT id,stt_text FROM repeat_attempts WHERE segment_id=? AND user_id=? ORDER BY created_at",
      id,
      user,
    );
    let passedText: string | undefined;
    for (const a of attempts) {
      const passed = wordDiff(text, a.stt_text).perfect;
      await this.rows(
        "UPDATE repeat_attempts SET passed=? WHERE id=? RETURNING id",
        passed ? 1 : 0,
        a.id,
      );
      if (passed) passedText = a.stt_text;
    }
    return { ...piece, passedText, passed: piece.passed || !!passedText };
  }
  /** Moving past a sentence with Next counts it as passed. */
  async accept(user: number, id: string) {
    const [row] = await this.rows<{ id: string }>(
      `UPDATE listening_segments SET accepted=1 WHERE id=? AND session_id IN (${owned}) RETURNING id`,
      id,
      user,
    );
    return row;
  }
  /** Start the session over: forget every attempt and return to the first sentence. */
  async reset(user: number, id: string) {
    const [session] = await this.rows<Session>(
      `UPDATE listening_sessions SET current_index=0 WHERE user_id=? AND id=? AND status='active' RETURNING ${fields}`,
      user,
      id,
    );
    if (!session) return;
    const inSession = "SELECT id FROM listening_segments WHERE session_id=?";
    await this.rows(
      `DELETE FROM repeat_attempts WHERE segment_id IN (${inSession}) RETURNING id`,
      id,
    );
    await this.rows(
      "UPDATE listening_segments SET accepted=0 WHERE session_id=? RETURNING id",
      id,
    );
    return session;
  }
  async analysis(user: number, piece: Segment, result?: AnalysisResult) {
    const where = `WHERE id=? AND text=? AND session_id IN (${owned})`;
    const [row] = await this.rows<{ analysis: string | null }>(
      result
        ? `UPDATE listening_segments SET analysis=? ${where} RETURNING analysis`
        : `SELECT analysis FROM listening_segments ${where}`,
      ...(result ? [JSON.stringify(result)] : []),
      piece.id,
      piece.text,
      user,
    );
    return row?.analysis
      ? (JSON.parse(row.analysis) as AnalysisResult)
      : undefined;
  }
  async attempt(user: number, id: string, text: string, passed: boolean) {
    const [row] = await this.rows<{ id: string }>(
      `INSERT INTO repeat_attempts(id,user_id,created_at,stt_text,passed,segment_id)
 SELECT ?,?,?,?,?,id FROM listening_segments WHERE id=? AND session_id IN (${owned}) RETURNING id`,
      randomUUID(),
      user,
      new Date().toISOString(),
      text,
      passed ? 1 : 0,
      id,
      user,
    );
    return row?.id;
  }
}
let store: ListeningStore | undefined;
export function listeningStore() {
  if (store) return store;
  const provider = process.env.DATASTORE_PROVIDER?.trim().toLowerCase();
  const url = process.env.DATABASE_URL?.trim();
  const pg =
    provider === "postgres" ||
    (provider !== "sqlite" && process.env.NODE_ENV !== "test" && url);
  if (pg && !url) throw Error("Missing DATABASE_URL");
  return (store = new ListeningStore(
    pg ? new Pool({ connectionString: url }) : new Database(getDatabasePath()),
  ));
}
