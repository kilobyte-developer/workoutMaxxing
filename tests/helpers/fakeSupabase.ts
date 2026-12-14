/**
 * A controllable stand-in for `@/services/supabase`.
 *
 * It implements just enough of the PostgREST builder for the sync engine —
 * `upsert`, `update().eq()`, and a filtered `select()` — over an in-memory
 * table store, plus switches for going offline and for failing a set number of
 * requests.
 *
 * The point is to test the engine's *guarantees* (nothing lost, nothing
 * duplicated, history never rewritten) against something that behaves like a
 * server, including the awkward case where a write succeeds but the response
 * never arrives.
 */

type Row = Record<string, unknown>;

export interface RequestRecord {
  table: string;
  op: 'upsert' | 'update' | 'select';
  /** True when the request was rejected before touching the store. */
  failed: boolean;
}

class FakeServer {
  tables = new Map<string, Map<string, Row>>();
  online = true;
  /** Reject this many upcoming requests with a network error. */
  failures = 0;
  /**
   * Apply the write, then fail the response. Models a request that reached the
   * server and committed, but whose reply was lost — the case where a naive
   * retry would duplicate data.
   */
  failAfterWrite = 0;
  /**
   * Columns this server does not have, per table.
   *
   * Models a Postgres schema that has not caught up with the device's: an
   * upsert naming one of these columns is rejected whole, with PostgREST's own
   * wording, exactly as the hosted project does before its migration is
   * applied.
   */
  missingColumns = new Map<string, Set<string>>();
  requests: RequestRecord[] = [];
  session: { user: { id: string } } | null = { user: { id: 'test-user' } };

  reset(): void {
    this.tables.clear();
    this.online = true;
    this.failures = 0;
    this.failAfterWrite = 0;
    this.missingColumns.clear();
    this.requests = [];
    this.session = { user: { id: 'test-user' } };
  }

  /** Declare a column absent from this server's schema. */
  dropColumn(table: string, column: string): void {
    const existing = this.missingColumns.get(table);
    if (existing) existing.add(column);
    else this.missingColumns.set(table, new Set([column]));
  }

  /** The column this server would reject in `body`, if any. */
  rejectedColumn(table: string, body: Row): string | null {
    const missing = this.missingColumns.get(table);
    if (!missing) return null;
    for (const key of Object.keys(body)) {
      if (missing.has(key)) return key;
    }
    return null;
  }

  table(name: string): Map<string, Row> {
    const existing = this.tables.get(name);
    if (existing) return existing;
    const created = new Map<string, Row>();
    this.tables.set(name, created);
    return created;
  }

  rows(name: string): Row[] {
    return [...this.table(name).values()];
  }

  count(name: string): number {
    return this.table(name).size;
  }

  countRequests(table: string, op: RequestRecord['op']): number {
    return this.requests.filter((entry) => entry.table === table && entry.op === op).length;
  }

  /** Seed a row as if another device had written it. */
  seed(name: string, row: Row): void {
    this.table(name).set(String(row.id), { ...row });
  }
}

export const fakeServer = new FakeServer();

class NetworkError extends Error {
  constructor() {
    super('Network request failed');
  }
}

type Result<T> = { data: T; error: { message: string } | null };

class QueryBuilder implements PromiseLike<Result<Row[] | null>> {
  private filters: { column: string; value: unknown; op: 'eq' | 'gt' | 'is' }[] = [];
  private limitCount = Infinity;
  private orderColumn: string | null = null;
  private pendingUpdate: Row | null = null;
  private mode: 'select' | 'update' = 'select';

  constructor(private readonly tableName: string) {}

  select(_columns?: string): this {
    this.mode = 'select';
    return this;
  }

  update(patch: Row): this {
    this.mode = 'update';
    this.pendingUpdate = patch;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ column, value, op: 'eq' });
    return this;
  }

  gt(column: string, value: unknown): this {
    this.filters.push({ column, value, op: 'gt' });
    return this;
  }

  is(column: string, value: unknown): this {
    this.filters.push({ column, value, op: 'is' });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ column, value: values, op: 'eq' });
    return this;
  }

  order(column: string, _options?: { ascending?: boolean }): this {
    this.orderColumn = column;
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  maybeSingle(): PromiseLike<Result<Row | null>> {
    return this.then((result) => ({
      data: Array.isArray(result.data) ? (result.data[0] ?? null) : null,
      error: result.error,
    })) as PromiseLike<Result<Row | null>>;
  }

  private matches(row: Row): boolean {
    return this.filters.every((filter) => {
      const actual = row[filter.column];
      if (filter.op === 'eq') {
        if (Array.isArray(filter.value)) return filter.value.includes(actual);
        return actual === filter.value;
      }
      if (filter.op === 'gt') return String(actual ?? '') > String(filter.value ?? '');
      if (filter.op === 'is') return actual === filter.value;
      return true;
    });
  }

  private run(): Result<Row[] | null> {
    const op = this.mode;

    if (!fakeServer.online || fakeServer.failures > 0) {
      if (fakeServer.failures > 0) fakeServer.failures -= 1;
      fakeServer.requests.push({ table: this.tableName, op, failed: true });
      return { data: null, error: { message: new NetworkError().message } };
    }

    const table = fakeServer.table(this.tableName);

    if (op === 'update' && this.pendingUpdate) {
      for (const [id, row] of table) {
        if (!this.matches(row)) continue;
        table.set(id, { ...row, ...this.pendingUpdate });
      }
      fakeServer.requests.push({ table: this.tableName, op, failed: false });
      return { data: null, error: null };
    }

    let rows = [...table.values()].filter((row) => this.matches(row));
    if (this.orderColumn) {
      const column = this.orderColumn;
      rows = rows.sort((a, b) => String(a[column] ?? '').localeCompare(String(b[column] ?? '')));
    }
    if (Number.isFinite(this.limitCount)) rows = rows.slice(0, this.limitCount);

    fakeServer.requests.push({ table: this.tableName, op, failed: false });
    return { data: rows.map((row) => ({ ...row })), error: null };
  }

  then<TResult1 = Result<Row[] | null>, TResult2 = never>(
    onfulfilled?: ((value: Result<Row[] | null>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

class TableClient {
  constructor(private readonly tableName: string) {}

  select(columns?: string): QueryBuilder {
    return new QueryBuilder(this.tableName).select(columns);
  }

  update(patch: Row): QueryBuilder {
    return new QueryBuilder(this.tableName).update(patch);
  }

  /**
   * Upsert keyed on `id`.
   *
   * `ignoreDuplicates` reproduces `ON CONFLICT DO NOTHING`, which is how
   * immutable logs are pushed: once the server has the row, a later push must
   * leave it untouched.
   */
  async upsert(
    body: Row,
    options?: { onConflict?: string; ignoreDuplicates?: boolean },
  ): Promise<Result<null>> {
    if (!fakeServer.online || fakeServer.failures > 0) {
      if (fakeServer.failures > 0) fakeServer.failures -= 1;
      fakeServer.requests.push({ table: this.tableName, op: 'upsert', failed: true });
      return { data: null, error: { message: new NetworkError().message } };
    }

    // Schema mismatch is rejected before anything is written, and the whole
    // row is rejected — PostgREST does not partially apply a payload.
    const rejected = fakeServer.rejectedColumn(this.tableName, body);
    if (rejected) {
      fakeServer.requests.push({ table: this.tableName, op: 'upsert', failed: true });
      return {
        data: null,
        error: {
          message: `Could not find the '${rejected}' column of '${this.tableName}' in the schema cache`,
        },
      };
    }

    const table = fakeServer.table(this.tableName);
    const id = String(body.id);
    const existing = table.get(id);

    if (!existing || !options?.ignoreDuplicates) {
      table.set(id, { ...(existing ?? {}), ...body });
    }

    if (fakeServer.failAfterWrite > 0) {
      // The write landed; the response did not. A correct engine retries and
      // converges rather than inserting a second row.
      fakeServer.failAfterWrite -= 1;
      fakeServer.requests.push({ table: this.tableName, op: 'upsert', failed: true });
      return { data: null, error: { message: new NetworkError().message } };
    }

    fakeServer.requests.push({ table: this.tableName, op: 'upsert', failed: false });
    return { data: null, error: null };
  }
}

export const supabase = {
  from(tableName: string): TableClient {
    return new TableClient(tableName);
  },
  auth: {
    async getSession() {
      return { data: { session: fakeServer.session }, error: null };
    },
    async getUser() {
      return { data: { user: fakeServer.session?.user ?? null }, error: null };
    },
    async signOut() {
      return { error: null };
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe() {} } } };
    },
  },
  functions: {
    async invoke() {
      return { data: null, error: { message: 'not implemented in tests' } };
    },
  },
};

/** Mirrors the real classifier so retry behaviour is identical under test. */
export function isNetworkError(error: unknown): boolean {
  if (!error) return false;
  const message = (
    error instanceof Error ? error.message : String((error as { message?: string }).message ?? error)
  ).toLowerCase();
  return (
    message.includes('network request failed') ||
    message.includes('failed to fetch') ||
    message.includes('network error') ||
    message.includes('timeout') ||
    message.includes('connection') ||
    message.includes('offline')
  );
}

export async function hasValidSession(): Promise<boolean> {
  return fakeServer.session != null;
}

export async function currentUserId(): Promise<string | null> {
  return fakeServer.session?.user.id ?? null;
}
