import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import type { FullConfig } from '@playwright/test';
import { Client } from 'pg';
import {
  assertTestDatabaseIdentity,
  databaseIdentityQuery,
  getTestDatabaseTarget,
  type DatabaseIdentity,
} from './database-target';

export default async function prepareDatabase(config: FullConfig) {
  if (config.workers !== 1) {
    throw new Error(
      'PostgreSQL integration requires one Playwright worker per database.',
    );
  }

  const { connectionString } = getTestDatabaseTarget();
  const lock = new Client({ connectionString, connectionTimeoutMillis: 5_000 });
  await lock.connect();

  try {
    const identity = await lock.query<DatabaseIdentity>(databaseIdentityQuery);
    assertTestDatabaseIdentity(identity.rows[0]);

    // Keep this session open until all workers finish so separate runs cannot reset each other's data.
    const result = await lock.query<{ acquired: boolean }>(
      'SELECT pg_try_advisory_lock(144992026, 91) AS acquired',
    );
    if (!result.rows[0]?.acquired) {
      throw new Error(
        'The integration database is already in use. Choose a different test database.',
      );
    }

    process.env.DATABASE_URL = connectionString;
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_MOCK_ENABLED = 'true';
    process.env.PAYMENT_MOCK_SIGNING_SECRET = randomBytes(32).toString('hex');

    const prismaCli = resolve(
      dirname(require.resolve('prisma/package.json')),
      'build/index.js',
    );
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: workspaceRoot,
      // Keep the verified URL authoritative even when the calling shell enables dotenv overrides.
      env: { ...process.env, DOTENV_CONFIG_OVERRIDE: '' },
      stdio: 'inherit',
      timeout: 60_000,
    });

    return () => lock.end();
  } catch (error) {
    await lock.end();
    throw error;
  }
}
