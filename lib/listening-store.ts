import Database from "better-sqlite3";
import { Pool } from "pg";
import { getDatabasePath } from "./storage-paths";
import type { Session, Segment, Summary } from "./listening";
import type { AnalysisResult } from "./types";
import type { Piece } from "./segment";
import { randomUUID } from "node:crypto";

const fields =
  'id,title,status,created_at AS "createdAt",duration_ms AS "durationMs",current_index AS "currentIndex"';
const segmentFields =
  'id,idx,text,start_ms AS "startMs",end_ms AS "endMs",timings';
type StoredSegment = Segment & { timings: string | null };
function decode({ timings, ...piece }: StoredSegment): Segment {
  return timings ? { ...piece, words: JSON.parse(timings) } : piece;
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
 ${["dictation", "repeat"]
   .map(
     (kind) => `CREATE TABLE IF NOT EXISTS ${kind}_attempts(
 id TEXT PRIMARY KEY,segment_id TEXT NOT NULL REFERENCES listening_segments(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,
 ${kind === "dictation" ? "typed_text TEXT NOT NULL,word_accuracy REAL NOT NULL" : "stt_text TEXT NOT NULL"});`,
   )
   .join("\n")}`;
    if (this.db instanceof Pool) {
      await this.db.query(
        ddl +
          `
        ALTER TABLE listening_segments ADD COLUMN IF NOT EXISTS timings TEXT,
          ADD COLUMN IF NOT EXISTS analysis TEXT;`,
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
 CAST((SELECT count(*) FROM listening_segments WHERE session_id=l.id) AS INTEGER) AS "segmentCount"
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
    const count = async (kind: string) =>
      Number(
        (
          await this.rows<{ n: number }>(
            `SELECT count(*) n FROM ${kind}_attempts WHERE user_id=? AND segment_id IN (SELECT id FROM listening_segments WHERE ${filter})`,
            user,
            user,
            id,
          )
        )[0].n,
      );
    return {
      session,
      segments: segments.map(decode),
      attemptCounts: {
        dictation: await count("dictation"),
        repeat: await count("repeat"),
      },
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
        : " AND EXISTS(SELECT 1 FROM listening_segments WHERE session_id=listening_sessions.id AND idx=?)";
    return (
      await this.rows<Session>(
        `UPDATE listening_sessions SET ${set} WHERE user_id=? AND id=? AND status='active'${guard} RETURNING ${fields}`,
        index ?? new Date().toISOString(),
        user,
        id,
        ...(index === null ? [] : [index]),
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
    return row && decode(row);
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
  async attempt(user: number, id: string, text: string, accuracy?: number) {
    const dict = accuracy !== undefined;
    const [row] = await this.rows<{ id: string }>(
      `INSERT INTO ${dict ? "dictation" : "repeat"}_attempts
 (id,user_id,created_at,${dict ? "typed_text,word_accuracy" : "stt_text"},segment_id)
 SELECT ?,?,?,?,${dict ? "?," : ""}id FROM listening_segments WHERE id=? AND session_id IN (${owned}) RETURNING id`,
      randomUUID(),
      user,
      new Date().toISOString(),
      text,
      ...(dict ? [accuracy] : []),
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
