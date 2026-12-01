import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
  encoding: 'utf8',
  timeout: 120000,
});
if (result.error || result.status === null || result.status > 1)
  throw result.error ?? new Error('npm audit did not complete');
const audit = JSON.parse(result.stdout);
if (audit.error || !audit.metadata?.vulnerabilities || !audit.vulnerabilities)
  throw new Error('npm audit returned no valid vulnerability report');
await mkdir('test-output/security', { recursive: true });
await writeFile(
  'test-output/security/dependency-audit.json',
  JSON.stringify(audit, null, 2),
);
const baseline = JSON.parse(
  await readFile('docs/testing/security-baseline.json', 'utf8'),
);
const known = new Set(
  baseline.acceptedAdvisories.map(
    (item) => `${item.package}:${item.source}:${item.severity}`,
  ),
);
const regressions = [];
for (const [name, vulnerability] of Object.entries(audit.vulnerabilities)) {
  for (const advisory of vulnerability.via) {
    if (
      typeof advisory !== 'object' ||
      !['high', 'critical'].includes(advisory.severity)
    )
      continue;
    if (!known.has(`${name}:${advisory.source}:${advisory.severity}`))
      regressions.push({ package: name, ...advisory });
  }
}
console.log(
  JSON.stringify(
    {
      current: audit.metadata.vulnerabilities,
      baselineDate: baseline.measuredAt,
      knownRiskPolicy:
        'Existing advisories remain open; fail on any new high/critical package-advisory pair or escalation',
      regressions,
    },
    null,
    2,
  ),
);
if (regressions.length) process.exitCode = 1;
