/**
 * SQLite connection, migrations and query helpers.
 *
 * One connection is shared for the whole app lifetime. WAL journaling is
 * enabled so a read never blocks the write that is logging a set, and foreign
 * keys are left **off** deliberately: rows arrive from the sync pull in
 * dependency order but a partial pull (say, sets before their session, if a
 * request fails midway) must not be rejected outright. Referential integrity
 * is enforced in Postgres, where the data is complete.
 */

import * as SQLite from 'expo-sqlite';
import { MIGRATIONS, SCHEMA_VERSION } from './schema';

export const DATABASE_NAME = 'workoutmaxxing.db';

let database: SQLite.SQLiteDatabase | null = null;
let openPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Open (once) and migrate the local database. */
export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (database) return database;
  if (!openPromise) {
    openPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await db.execAsync('PRAGMA foreign_keys = OFF;');
      await migrate(db);
      database = db;
      return db;
    })().catch((error) => {
      // Let the next caller retry rather than caching a rejected promise.
      openPromise = null;
      throw error;
    });
  }
  return openPromise;
}

/** Apply any migrations the database has not seen yet. */
export async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;

  if (current >= SCHEMA_VERSION) return;

  for (let version = current; version < MIGRATIONS.length; version += 1) {
    const sql = MIGRATIONS[version];
    if (!sql) continue;
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync(sql);
    });
    // PRAGMA cannot be parameterised, and `version + 1` is a loop counter.
    await db.execAsync(`PRAGMA user_version = ${version + 1}`);
  }
}

/* ------------------------------------------------------------------ */
/* Query helpers                                                       */
/* ------------------------------------------------------------------ */

export type BindValue = string | number | null;

/** Run a statement that writes. */
export async function run(sql: string, params: BindValue[] = []): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(sql, params);
}

/** Fetch every matching row. */
export async function all<T>(sql: string, params: BindValue[] = []): Promise<T[]> {
  const db = await getDatabase();
  return db.getAllAsync<T>(sql, params);
}

/** Fetch the first matching row, or null. */
export async function first<T>(sql: string, params: BindValue[] = []): Promise<T | null> {
  const db = await getDatabase();
  return db.getFirstAsync<T>(sql, params);
}

/** Fetch a single scalar from the first column of the first row. */
export async function scalar<T extends BindValue>(
  sql: string,
  params: BindValue[] = [],
): Promise<T | null> {
  const row = await first<Record<string, T>>(sql, params);
  if (!row) return null;
  const values = Object.values(row);
  return values.length > 0 ? (values[0] as T) : null;
}

/**
 * Run several statements atomically on a dedicated connection.
 *
 * Used for anything where a half-applied write would be visible to the user:
 * logging a set together with its PR row and outbox entries, for example.
 */
export async function transaction(
  task: (txn: SQLite.SQLiteDatabase) => Promise<void>,
): Promise<void> {
  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await task(txn as unknown as SQLite.SQLiteDatabase);
  });
}

/* ------------------------------------------------------------------ */
/* Key/value helpers                                                   */
/* ------------------------------------------------------------------ */

export async function getMeta(key: string): Promise<string | null> {
  const row = await first<{ value: string | null }>(
    'SELECT value FROM app_meta WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string | null): Promise<void> {
  await run(
    `INSERT INTO app_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const row = await first<{ value: string | null }>(
    'SELECT value FROM sync_meta WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setSyncMeta(key: string, value: string | null): Promise<void> {
  await run(
    `INSERT INTO sync_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

/* ------------------------------------------------------------------ */
/* Row conversion                                                      */
/* ------------------------------------------------------------------ */

/** SQLite has no boolean type; rows store 0/1. */
export const toBool = (value: unknown): boolean => value === 1 || value === true;
export const fromBool = (value: boolean): number => (value ? 1 : 0);

/** Parse a JSON column, returning the fallback on any malformed value. */
export function parseJsonColumn<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ */
/* Maintenance                                                         */
/* ------------------------------------------------------------------ */

/**
 * Close the connection. Only used by tests and by sign-out, which wipes the
 * local database so a second account on the same device cannot read the first
 * account's cached records.
 */
export async function closeDatabase(): Promise<void> {
  if (database) {
    await database.closeAsync();
    database = null;
    openPromise = null;
  }
}

/**
 * Delete every user row while leaving the schema in place. Called on sign-out.
 * The outbox is cleared too: those operations belong to the account that is
 * leaving, and there is no longer a session able to push them.
 */
export async function clearAllUserData(): Promise<void> {
  const db = await getDatabase();
  const tables = [
    'profiles',
    'weekly_checkins',
    'sleep_logs',
    'workout_plans',
    'plan_days',
    'planned_exercises',
    'workout_sessions',
    'workout_exercises',
    'workout_sets',
    'personal_records',
    'cardio_sessions',
    'cardio_segments',
    'custom_exercises',
    'ai_recommendations',
    'community_posts',
    'community_comments',
    'community_likes',
    'outbox',
    'sync_meta',
    'app_meta',
  ];
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const table of tables) {
      await txn.execAsync(`DELETE FROM ${table}`);
    }
  });
}
