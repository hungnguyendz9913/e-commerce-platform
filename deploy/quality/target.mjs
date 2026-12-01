import { Client } from 'pg';

export function localOrigin(value) {
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Quality tools require a loopback origin without credentials, path or query',
    );
  }
  return url.origin;
}

export async function testDatabase() {
  const url = new URL(process.env.SHOPVN_TEST_DATABASE_URL ?? '');
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username !== 'shopvn_test' ||
    !/^shopvn_test(?:_[a-z0-9]+)*$/.test(url.pathname.slice(1)) ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Quality data tools require loopback shopvn_test[_suffix] owned by shopvn_test',
    );
  }
  const db = new Client({
    connectionString: url.href,
    connectionTimeoutMillis: 5000,
  });
  await db.connect();
  try {
    const {
      rows: [identity],
    } =
      await db.query(`SELECT current_database() AS database, current_user AS role,
      pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=current_database()`);
    if (
      identity.database !== url.pathname.slice(1) ||
      identity.role !== 'shopvn_test' ||
      identity.owner !== 'shopvn_test'
    ) {
      throw new Error(
        'Quality database identity does not match the disposable target',
      );
    }
    return db;
  } catch (error) {
    await db.end();
    throw error;
  }
}
