/**
 * `expo-sqlite` stand-in for tests, backed by Node's built-in SQLite.
 *
 * This is deliberately a real database rather than a stub: the migrations, the
 * schema constraints, the partial unique indexes and every line of SQL in the
 * repositories execute exactly as they do on device. A hand-written fake would
 * have let a broken `ON CONFLICT` clause pass its own tests.
 *
 * Only the surface the app actually uses is implemented.
 */

import { DatabaseSync, type StatementSync } from 'node:sqlite';

type BindValue = string | number | null | bigint | Uint8Array;

/** Named parameters arrive as `{ $name: value }`; node:sqlite wants `{ name }`. */
function normaliseParams(params: unknown[]): BindValue[] | Record<string, BindValue> {
  if (params.length === 1 && isPlainObject(params[0])) {
    const source = params[0] as Record<string, unknown>;
    const result: Record<string, BindValue> = {};
    for (const [key, value] of Object.entries(source)) {
      result[key.replace(/^[$:@]/, '')] = toBindValue(value);
    }
    return result;
  }
  const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
  return (flat as unknown[]).map(toBindValue);
}

function isPlainObject(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Uint8Array)
  );
}

function toBindValue(value: unknown): BindValue {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'bigint') {
    return value;
  }
  if (value instanceof Uint8Array) return value;
  return JSON.stringify(value);
}

/** node:sqlite returns null-prototype rows; the app expects ordinary objects. */
function plain<T>(row: unknown): T {
  return row == null ? (row as T) : ({ ...(row as object) } as T);
}

class TestDatabase {
  readonly databaseName: string;
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(databaseName: string) {
    this.databaseName = databaseName;
    this.db = new DatabaseSync(':memory:');
  }

  private prepare(source: string): StatementSync {
    return this.db.prepare(source);
  }

  async execAsync(source: string): Promise<void> {
    this.db.exec(source);
  }

  execSync(source: string): void {
    this.db.exec(source);
  }

  async runAsync(source: string, ...params: unknown[]) {
    const bound = normaliseParams(params);
    const statement = this.prepare(source);
    // node:sqlite overloads these as either variadic scalars or a single
    // named-parameter object, so the branch has to happen at the call site.
    const result = Array.isArray(bound) ? statement.run(...bound) : statement.run(bound);
    return {
      lastInsertRowId: Number(result.lastInsertRowid ?? 0),
      changes: Number(result.changes ?? 0),
    };
  }

  async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
    const bound = normaliseParams(params);
    const statement = this.prepare(source);
    const rows = Array.isArray(bound) ? statement.all(...bound) : statement.all(bound);
    return rows.map((row) => plain<T>(row));
  }

  async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
    const bound = normaliseParams(params);
    const statement = this.prepare(source);
    const row = Array.isArray(bound) ? statement.get(...bound) : statement.get(bound);
    return row == null ? null : plain<T>(row);
  }

  /**
   * Transactions run against the same connection. `node:sqlite` is synchronous,
   * so the "exclusive" guarantee the app relies on holds trivially here.
   */
  async withExclusiveTransactionAsync(
    task: (txn: TestDatabase) => Promise<void>,
  ): Promise<void> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      await task(this);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    await this.withExclusiveTransactionAsync(async () => {
      await task();
    });
  }

  async closeAsync(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}

/**
 * Open databases, keyed by name.
 *
 * Reopening the same name returns the same instance, which is what lets a test
 * simulate "close and reopen the app" by resetting the app's module state
 * while the stored data survives — exactly the scenario the offline
 * requirements care about.
 *
 * The map is parked on `globalThis` deliberately: `jest.resetModules()` would
 * otherwise re-evaluate this module and hand back an empty store, which would
 * make a restart look like a wipe and quietly pass a test that should fail.
 * A device's database file survives the process; so must this.
 */
const DATABASE_REGISTRY = Symbol.for('workoutmaxxing.test.databases');

const globalRegistry = globalThis as unknown as Record<symbol, Map<string, TestDatabase>>;
if (!globalRegistry[DATABASE_REGISTRY]) {
  globalRegistry[DATABASE_REGISTRY] = new Map<string, TestDatabase>();
}
const databases = globalRegistry[DATABASE_REGISTRY];

export async function openDatabaseAsync(databaseName: string): Promise<TestDatabase> {
  const existing = databases.get(databaseName);
  if (existing) return existing;
  const created = new TestDatabase(databaseName);
  databases.set(databaseName, created);
  return created;
}

export function openDatabaseSync(databaseName: string): TestDatabase {
  const existing = databases.get(databaseName);
  if (existing) return existing;
  const created = new TestDatabase(databaseName);
  databases.set(databaseName, created);
  return created;
}

/** Drop every database. Call between tests that need a clean slate. */
export function __resetDatabases(): void {
  for (const database of databases.values()) {
    void database.closeAsync();
  }
  databases.clear();
}

export type SQLiteDatabase = TestDatabase;

export default { openDatabaseAsync, openDatabaseSync };
