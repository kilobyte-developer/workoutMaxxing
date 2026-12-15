/**
 * Writes to the local database run one at a time.
 *
 * On a device, `withExclusiveTransactionAsync` gives a transaction its own
 * SQLite connection, and SQLite admits a single writer. A write on the main
 * connection that lands while a transaction holds the lock fails at once with
 * "Error code 5: database is locked" — which is what a fresh install's first
 * sign-in hit, with the startup sync pull overlapping the profile save.
 *
 * The test double runs transactions on the *same* connection instead, so it
 * cannot raise that error. What it can show is the invariant that prevents
 * it: a write issued while a transaction is open waits for that transaction
 * rather than running alongside it. On a shared connection the same overlap
 * fails differently — the stray write executes inside the transaction and is
 * rolled back with it — so these tests fail without the queue either way.
 */

import { __resetDatabases } from './mocks/expo-sqlite';
import {
  closeDatabase,
  exclusiveWrite,
  getMeta,
  run,
  setMeta,
  transaction,
} from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';

jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

beforeEach(async () => {
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
});

/** A promise plus the function that resolves it. */
function gate(): { opened: Promise<void>; open: () => void } {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** Let every pending microtask and timer callback run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('the write queue', () => {
  it('holds a write until the open transaction has committed', async () => {
    const order: string[] = [];
    const { opened, open } = gate();

    const txn = transaction(async (connection) => {
      order.push('transaction:start');
      await opened;
      await connection.runAsync(
        "INSERT INTO app_meta (key, value) VALUES ('from-transaction', '1')",
      );
      order.push('transaction:end');
    });
    const write = setMeta('from-run', '1').then(() => order.push('run'));

    await settle();
    expect(order).toEqual(['transaction:start']);

    open();
    await Promise.all([txn, write]);
    expect(order).toEqual(['transaction:start', 'transaction:end', 'run']);
  });

  it('keeps a queued write when the transaction ahead of it rolls back', async () => {
    const { opened, open } = gate();

    const failing = transaction(async (connection) => {
      await opened;
      await connection.runAsync(
        "INSERT INTO app_meta (key, value) VALUES ('rolled-back', '1')",
      );
      throw new Error('task failed');
    });
    const write = setMeta('survivor', 'kept');

    await settle();
    open();

    await expect(failing).rejects.toThrow('task failed');
    await write;
    expect(await getMeta('rolled-back')).toBeNull();
    expect(await getMeta('survivor')).toBe('kept');
  });

  it('does not let one failed write block the writes behind it', async () => {
    const broken = run('INSERT INTO no_such_table (x) VALUES (1)');
    const next = setMeta('after-failure', 'ok');

    await expect(broken).rejects.toThrow();
    await next;
    expect(await getMeta('after-failure')).toBe('ok');
  });

  it('runs writes in the order they were issued', async () => {
    const writes = Array.from({ length: 25 }, (_, index) => setMeta('counter', String(index)));
    await Promise.all(writes);
    expect(await getMeta('counter')).toBe('24');
  });

  it('keeps a read-then-write in exclusiveWrite free of interleaved writes', async () => {
    await setMeta('balance', '0');
    const increments = Array.from({ length: 20 }, () =>
      exclusiveWrite(async (db) => {
        const row = await db.getFirstAsync<{ value: string }>(
          "SELECT value FROM app_meta WHERE key = 'balance'",
        );
        // Yield between the read and the write, as a real native call would.
        await new Promise((resolve) => setTimeout(resolve, 1));
        await db.runAsync("UPDATE app_meta SET value = ? WHERE key = 'balance'", [
          String(Number(row?.value ?? 0) + 1),
        ]);
      }),
    );
    await Promise.all(increments);
    expect(await getMeta('balance')).toBe('20');
  });
});
