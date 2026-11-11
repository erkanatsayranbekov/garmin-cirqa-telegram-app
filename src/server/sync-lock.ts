type LockConnection = {
  query(sql: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
};

// A separate two-key namespace avoids legacy session locks left in pooled
// backends. An open transaction pins the backend until rollback/disconnect.
export async function acquireSyncLock(client: LockConnection) {
  await client.query("BEGIN");
  await client.query("SET LOCAL idle_in_transaction_session_timeout = '120s'");
  const result = await client.query(
    "SELECT pg_try_advisory_xact_lock($1::integer,$2::integer) AS ok",
    [19471110, 1],
  );
  return (result.rows[0] as { ok?: unknown })?.ok === true;
}

export async function releaseSyncLock(client: LockConnection) {
  await client.query("ROLLBACK");
}
