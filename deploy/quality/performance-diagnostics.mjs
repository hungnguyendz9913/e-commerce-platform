import { mkdir, appendFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { testDatabase } from './target.mjs';
const db = await testDatabase();
await mkdir('test-output/performance', { recursive: true });
await writeFile(
  'test-output/performance/environment.json',
  JSON.stringify(
    {
      node: process.version,
      platform: os.platform(),
      architecture: os.arch(),
      cpus: os.cpus().map((cpu) => cpu.model),
      memoryBytes: os.totalmem(),
      startedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);
let stopped = false;
process.once('SIGTERM', () => {
  stopped = true;
});
process.once('SIGINT', () => {
  stopped = true;
});
try {
  for (let sample = 0; sample < 2200 && !stopped; sample++) {
    const {
      rows: [database],
    } = await db.query(`SELECT numbackends,xact_commit,xact_rollback,deadlocks,
      blks_read,blks_hit,temp_bytes FROM pg_stat_database WHERE datname=current_database()`);
    const { rows: waits } =
      await db.query(`SELECT state,wait_event_type,wait_event,count(*)::int AS connections
      FROM pg_stat_activity WHERE datname=current_database() GROUP BY state,wait_event_type,wait_event`);
    const {
      rows: [locks],
    } = await db.query(
      'SELECT count(*) FILTER (WHERE NOT granted)::int AS waiting FROM pg_locks',
    );
    const {
      rows: [settings],
    } = await db.query('SHOW max_connections');
    await appendFile(
      'test-output/performance/diagnostics.jsonl',
      JSON.stringify({
        at: new Date().toISOString(),
        loadAverage: os.loadavg(),
        freeMemoryBytes: os.freemem(),
        database,
        waits,
        locks,
        settings,
      }) + '\n',
    );
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
} finally {
  await db.end();
}
