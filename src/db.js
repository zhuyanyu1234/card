import SCHEMA from "../migrations/0001_init.sql";

let readyPromise = null;

/** Lazily apply the idempotent schema once per isolate (migrations remain the source of truth). */
export function ensureDb(env) {
  if (!env.DB) throw new Error("D1 binding DB is missing");
  if (!readyPromise) {
    // D1 exec() is newline-oriented and cannot run multi-line DDL; run each statement via prepare().
    const sql = SCHEMA.replace(/^\s*--.*$/gm, "").trim();
    const statements = sql.split(";").map((s) => s.trim()).filter(Boolean);
    readyPromise = (async () => {
      for (const statement of statements) await env.DB.prepare(statement).run();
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
