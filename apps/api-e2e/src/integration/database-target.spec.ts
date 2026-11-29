import { expect, test } from '@playwright/test';
import {
  assertTestDatabaseIdentity,
  getTestDatabaseTarget,
} from './support/database-target';

test('only allows a dedicated local integration database connection', () => {
  const rejected = [
    '',
    'not-a-url',
    'postgresql://shopvn_test@db.example.com/shopvn_test',
    'postgresql://shopvn_test@127.0.0.1/shopvn',
    'postgresql://shopvn@127.0.0.1/shopvn_test',
    'postgresql://shopvn_test@127.0.0.1/shopvn_test?schema=development',
    'postgresql://shopvn_test@127.0.0.1/shopvn_test?host=db.example.com',
    'https://shopvn_test@127.0.0.1/shopvn_test',
  ];
  for (const url of rejected) {
    expect(() => getTestDatabaseTarget(url)).toThrow(
      /must target a loopback shopvn_test database/,
    );
  }

  expect(
    getTestDatabaseTarget(
      'postgresql://shopvn_test@[::1]:55432/shopvn_test_local?schema=public',
    ).databaseName,
  ).toBe('shopvn_test_local');
});

test('requires the connected role to own the configured integration database', () => {
  const target = {
    database: getTestDatabaseTarget().databaseName,
    role: 'shopvn_test',
    owner: 'shopvn_test',
  };
  expect(() => assertTestDatabaseIdentity(target)).not.toThrow();
  for (const identity of [
    undefined,
    { ...target, database: 'shopvn' },
    { ...target, role: 'postgres' },
    { ...target, owner: 'postgres' },
  ]) {
    expect(() => assertTestDatabaseIdentity(identity)).toThrow(
      /does not own the configured test database/,
    );
  }
});
