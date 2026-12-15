import Database from "better-sqlite3";
import { Pool } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { getDatabasePath } from "./storage-paths";
import { generateAudio } from "./openai";
import {
  wordCount,
  type Attempt,
  type Drill,
  type HistoryItem,
  type SpeakingFeedback,
} from "./speaking/types";

const columns = 'id,theme_id AS "themeId",status,created_at AS "createdAt"';
export class SpeakingStore {
  private ready?: Promise<void>;
  private pending = new Map<string, Promise<Buffer>>();
  constructor(private db: Database.Database | Pool) {}
  private async init() {
    const ddl = `
 CREATE TABLE IF NOT EXISTS speaking_drills(
 id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),theme_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed')),created_at TEXT NOT NULL,completed_at TEXT);
 CREATE INDEX IF NOT EXISTS speaking_history ON speaking_drills(user_id,created_at);
 CREATE TABLE IF NOT EXISTS speaking_attempts(
 id TEXT PRIMARY KEY,drill_id TEXT NOT NULL REFERENCES speaking_drills(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id),question_index INTEGER NOT NULL CHECK(question_index BETWEEN 0 AND 3),
 question_text TEXT NOT NULL,transcript TEXT NOT NULL,duration_ms INTEGER NOT NULL,word_count INTEGER NOT NULL,
 feedback_json TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS speaking_by_drill ON speaking_attempts(user_id,drill_id,created_at);
 CREATE TABLE IF NOT EXISTS speaking_question_audio(
 question_hash TEXT PRIMARY KEY,audio_data ${this.db instanceof Pool ? "BYTEA" : "BLOB"} NOT NULL,created_at TEXT NOT NULL);`;
    if (this.db instanceof Pool) await this.db.query(ddl);
    else this.db.exec(ddl);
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
  async create(user: number, theme: string) {
    return (
      await this.rows<Drill>(
        `INSERT INTO speaking_drills(id,user_id,theme_id,created_at) VALUES(?,?,?,?) RETURNING ${columns}`,
        randomUUID(),
        user,
        theme,
        new Date().toISOString(),
      )
    )[0];
  }
  list(user: number) {
    return this.rows<HistoryItem>(
      `SELECT ${columns}, CAST((SELECT count(*) FROM speaking_attempts a WHERE a.user_id=d.user_id AND a.drill_id=d.id) AS INTEGER) AS "attemptCount" FROM speaking_drills d WHERE user_id=? ORDER BY created_at DESC`,
      user,
    );
  }
  async drill(user: number, id: string) {
    return (
      await this.rows<Drill>(
        `SELECT ${columns} FROM speaking_drills WHERE user_id=? AND id=?`,
        user,
        id,
      )
    )[0];
  }
  async attempts(user: number, id: string) {
    const rows = await this.rows<
      Omit<Attempt, "feedback"> & { feedback_json: string }
    >(
      `SELECT id,question_index AS "questionIndex",question_text AS "questionText",transcript,duration_ms AS "durationMs",word_count AS "wordCount",feedback_json,created_at AS "createdAt" FROM speaking_attempts WHERE user_id=? AND drill_id=? ORDER BY created_at`,
      user,
      id,
    );
    return rows.map(({ feedback_json, ...a }) => ({
      ...a,
      feedback: JSON.parse(feedback_json) as SpeakingFeedback | null,
    }));
  }
  async save(
    user: number,
    drillId: string,
    questionIndex: number,
    questionText: string,
    transcript: string,
    durationMs: number,
    feedback: SpeakingFeedback | null,
  ) {
    const attempt: Attempt = {
      id: randomUUID(),
      questionIndex,
      questionText,
      transcript,
      durationMs,
      wordCount: wordCount(transcript),
      feedback,
      createdAt: new Date().toISOString(),
    };
    const [saved] = await this.rows(
      `INSERT INTO speaking_attempts(id,question_index,question_text,transcript,duration_ms,word_count,feedback_json,created_at,drill_id,user_id)
 SELECT ?,?,?,?,?,?,?,?,id,user_id FROM speaking_drills WHERE user_id=? AND id=? AND status='active' RETURNING id`,
      attempt.id,
      questionIndex,
      questionText,
      transcript,
      durationMs,
      attempt.wordCount,
      JSON.stringify(feedback),
      attempt.createdAt,
      user,
      drillId,
    );
    return saved ? attempt : undefined;
  }
  async finish(user: number, id: string) {
    return (
      await this.rows<Drill>(
        `UPDATE speaking_drills SET status='completed',completed_at=? WHERE user_id=? AND id=? AND status='active'
 AND (SELECT count(DISTINCT question_index) FROM speaking_attempts WHERE drill_id=? AND user_id=?)=4 RETURNING ${columns}`,
        new Date().toISOString(),
        user,
        id,
        id,
        user,
      )
    )[0];
  }
  async audio(user: number, text: string) {
    const [owner] = await this.rows<{ tts_voice_id: string | null }>(
      "SELECT tts_voice_id FROM users WHERE id=?",
      user,
    );
    if (!owner) return;
    if (
      process.env.NODE_ENV === "development" &&
      process.env.LOCAL_STT_PYTHON &&
      !process.env.ELEVENLABS_API_KEY?.trim()
    ) {
      const { localVoice } = await import("./speaking/local-voice");
      return localVoice(text);
    }
    const voice = owner.tts_voice_id || "DXFkLCBUTmvXpp2QwZjA";
    const hash = createHash("sha256")
      .update(text + ":" + voice)
      .digest("hex");
    // Only app-authored questions are shared. Coalesce simultaneous cache misses.
    const pending = this.pending.get(hash);
    if (pending) return pending;
    const task = this.cachedAudio(hash, text, voice).finally(() =>
      this.pending.delete(hash),
    );
    this.pending.set(hash, task);
    return task;
  }
  private async cachedAudio(hash: string, text: string, voice: string) {
    const [cached] = await this.rows<{ audio_data: Buffer }>(
      "SELECT audio_data FROM speaking_question_audio WHERE question_hash=?",
      hash,
    );
    if (cached) return cached.audio_data;
    const { data } = await generateAudio(text, voice);
    await this.rows(
      "INSERT INTO speaking_question_audio(question_hash,audio_data,created_at) VALUES(?,?,?) ON CONFLICT(question_hash) DO NOTHING RETURNING question_hash",
      hash,
      data,
      new Date().toISOString(),
    );
    return data;
  }
}
let store: SpeakingStore | undefined;
export function speakingStore() {
  if (store) return store;
  const provider = process.env.DATASTORE_PROVIDER?.trim().toLowerCase(),
    url = process.env.DATABASE_URL?.trim();
  const pg =
    provider === "postgres" ||
    (provider !== "sqlite" && process.env.NODE_ENV !== "test" && url);
  if (pg && !url) throw Error("Missing DATABASE_URL");
  return (store = new SpeakingStore(
    pg ? new Pool({ connectionString: url }) : new Database(getDatabasePath()),
  ));
}
