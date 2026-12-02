import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { webkit } from '@playwright/test';

const require = createRequire(import.meta.url);
const { version } = require('@playwright/test/package.json');
const declared = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
).devDependencies['@playwright/test'];
assert.equal(
  version,
  declared,
  'The browser test runtime must match its exact pin',
);

// The official Linux image must contain the fixed WebKit networking library.
// A mismatched image also fails here because its expected bundle is absent.
const library = join(
  dirname(webkit.executablePath()),
  'minibrowser-wpe/sys/lib/libsoup-3.0.so.0',
);
const match = readFileSync(library)
  .toString('latin1')
  .match(/libsoup\/(\d+)\.(\d+)\.(\d+)/);
assert.ok(match, 'Cannot identify the bundled WebKit libsoup version');
const [major, minor, patch] = match.slice(1).map(Number);
assert.ok(
  major > 3 || (major === 3 && (minor > 6 || (minor === 6 && patch >= 6))),
  `WebKit libsoup ${major}.${minor}.${patch} predates the 3.6.6 networking fix`,
);
console.log(
  `Browser runtime: Playwright ${version}, libsoup ${major}.${minor}.${patch}`,
);
