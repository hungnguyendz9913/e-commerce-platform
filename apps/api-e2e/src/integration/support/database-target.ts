const testDatabaseName = /^shopvn_test(?:_[a-z0-9]+)*$/;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function getTestDatabaseTarget(
  connectionString = process.env.SHOPVN_TEST_DATABASE_URL,
) {
  const url =
    connectionString && URL.canParse(connectionString)
      ? new URL(connectionString)
      : undefined;

  if (
    !url ||
    !connectionString ||
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !loopbackHosts.has(url.hostname) ||
    url.username !== 'shopvn_test' ||
    !testDatabaseName.test(url.pathname.slice(1)) ||
    url.hash ||
    (url.search && url.search !== '?schema=public')
  ) {
    throw new Error(
      'SHOPVN_TEST_DATABASE_URL must target a loopback shopvn_test database owned by shopvn_test. A suffix such as shopvn_test_local and ?schema=public are allowed.',
    );
  }

  return { connectionString, databaseName: url.pathname.slice(1) };
}

export type DatabaseIdentity = {
  database: string;
  role: string;
  owner: string;
};

export const databaseIdentityQuery = `
  SELECT current_database() AS database, current_user AS role,
    pg_get_userbyid(datdba) AS owner
  FROM pg_database
  WHERE datname = current_database()
`;

export function assertTestDatabaseIdentity(
  identity: DatabaseIdentity | undefined,
) {
  const { databaseName } = getTestDatabaseTarget();
  if (
    !identity ||
    identity.database !== databaseName ||
    identity.role !== 'shopvn_test' ||
    identity.owner !== 'shopvn_test'
  ) {
    throw new Error(
      'PostgreSQL connection does not own the configured test database.',
    );
  }
}
