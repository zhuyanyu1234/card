import SCHEMA from "../migrations/0001_init.sql";
import SCHEMA_2 from "../migrations/0002_events_and_bans.sql";
import SCHEMA_3 from "../migrations/0003_feedback_and_announcements.sql";

let readyPromise = null;

/** Lazily apply the idempotent schema once per isolate (migrations remain the source of truth). */
export function ensureDb(env) {
  if (!env.DB) throw new Error("D1 binding DB is missing");
  if (!readyPromise) {
    // D1 exec() is newline-oriented and cannot run multi-line DDL; run each statement via prepare().
    const sql = `${SCHEMA}\n${SCHEMA_2}\n${SCHEMA_3}`.replace(/^\s*--.*$/gm, "").trim();
    const statements = sql.split(";").map((s) => s.trim()).filter(Boolean);
    readyPromise = (async () => {
      for (const statement of statements) {
        try {
          await env.DB.prepare(statement).run();
        } catch (err) {
          // ALTER TABLE ... ADD COLUMN 在已存在该列时会报 duplicate column，属幂等重放。
          if (/duplicate column name/i.test(String(err && err.message))) continue;
          throw err;
        }
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

export function nowMs() {
  return Date.now();
}

export function beijingDay(ts = Date.now()) {
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10);
}
