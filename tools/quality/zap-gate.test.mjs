import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { assessZap } from './zap-gate.mjs';
const policy = JSON.parse(
  await readFile('docs/testing/zap-baseline.json', 'utf8'),
);
const report = (id, risk, path = '/') => ({
  '@version': policy.scannerVersion,
  site: [
    {
      '@name': 'http://127.0.0.1:3000',
      alerts: [
        {
          pluginid: id,
          riskcode: String(risk),
          instances: [{ uri: `http://127.0.0.1:3000${path}` }],
        },
      ],
    },
  ],
});
test('known CSP debt remains visible and is never a clean scan', () => {
  const result = assessZap(report('10038', 2), policy);
  assert.equal(result.passed, true);
  assert.equal(result.cleanScan, false);
  assert.equal(result.findings[0].classification, 'existing-debt');
});
test('new medium alerts and severity escalation fail', () => {
  assert.equal(assessZap(report('12345', 2), policy).passed, false);
  assert.equal(assessZap(report('10038', 3), policy).passed, false);
});
test('CSRF review is limited to the public reset request', () => {
  assert.equal(
    assessZap(report('10202', 2, '/forgot-password'), policy).passed,
    true,
  );
  assert.equal(
    assessZap(report('10202', 2, '/customer/profile'), policy).passed,
    false,
  );
});
test('scanner failures, foreign targets and outdated scanner warnings fail closed', () => {
  assert.throws(() =>
    assessZap({ ...report('10038', 2), '@version': '2.16.1' }, policy),
  );
  assert.throws(() =>
    assessZap({ '@version': policy.scannerVersion, site: [] }, policy),
  );
  const foreign = report('10038', 2);
  foreign.site[0].alerts[0].instances[0].uri = 'https://example.com/';
  assert.throws(() => assessZap(foreign, policy));
  const malformedRisk = report('12345', 2);
  malformedRisk.site[0].alerts[0].riskcode = '';
  assert.throws(() => assessZap(malformedRisk, policy));
  assert.equal(assessZap(report('10116', 1), policy).passed, false);
});
