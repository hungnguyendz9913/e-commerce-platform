import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { localOrigin } from '../../deploy/quality/target.mjs';

export function assessZap(report, policy) {
  if (
    report?.['@version'] !== policy.scannerVersion ||
    !Array.isArray(report.site) ||
    !report.site.length
  )
    throw new Error('Missing sites or unexpected scanner version');
  const findings = [];
  for (const site of report.site) {
    const origin = localOrigin(site['@name']);
    if (!Array.isArray(site.alerts))
      throw new Error('Missing alert collection');
    for (const alert of site.alerts) {
      const pluginId = String(alert.pluginid);
      const risk = Number(alert.riskcode);
      if (
        !/^\d+$/.test(pluginId) ||
        !/^[0-3]$/.test(String(alert.riskcode)) ||
        !Number.isInteger(risk) ||
        risk < 0 ||
        risk > 3 ||
        !Array.isArray(alert.instances) ||
        !alert.instances.length
      )
        throw new Error('Malformed alert');
      for (const instance of alert.instances) {
        const url = new URL(instance.uri);
        if (url.origin !== origin) throw new Error('Unexpected scan target');
        const review = policy.reviews.find(
          (entry) =>
            entry.pluginId === pluginId &&
            risk <= entry.maxRisk &&
            (entry.path === '*' || entry.path === url.pathname),
        );
        findings.push({
          pluginId,
          risk,
          url: url.href,
          classification: review?.classification ?? 'unreviewed',
          reason: review?.reason ?? null,
          blocked: pluginId === '10116' || (risk >= 2 && !review),
        });
      }
    }
  }
  return {
    scannerVersion: report['@version'],
    cleanScan: findings.length === 0,
    passed: !findings.some((finding) => finding.blocked),
    findings,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const report = JSON.parse(
    await readFile(process.argv[2] ?? 'test-output/security/zap.json', 'utf8'),
  );
  const policy = JSON.parse(
    await readFile('docs/testing/zap-baseline.json', 'utf8'),
  );
  const result = assessZap(report, policy);
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
}
