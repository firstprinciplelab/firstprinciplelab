#!/usr/bin/env node
'use strict';

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  auditEnvText,
  compareEnvParsers,
  parseEnvText,
  sanitizeEnvText,
  schemaFromEnvAudit,
} from '../src/enterprise/env/EnvAudit.js';

const input = path.resolve(process.argv[2] || '.env');
const root = path.resolve(process.argv[3] || process.cwd());
const envDirectory = path.join(root, 'env');
const examplesDirectory = path.join(root, 'examples');
const reportDirectory = path.join(root, 'reports');
const text = await readFile(input, 'utf8');
const audit = auditEnvText(text, {
  source: path.basename(input),
  production: true,
  assumeShared: true,
  duplicatePolicy: 'warn',
});
const parserParity = compareEnvParsers(text);
const sanitized = sanitizeEnvText(text, {
  dedupe: true,
  preserveSecretReferences: true,
  preserveEmptySecrets: true,
});
const schema = schemaFromEnvAudit(audit, { production: true, unknownKeys: 'warn' });

// Defense in depth: make sure no original literal secret remains as the
// effective value of the sanitized example.
const before = parseEnvText(text);
const after = parseEnvText(sanitized);
const afterByKey = new Map(after.entries.map((entry) => [entry.key, entry]));
for (const entry of before.entries) {
  if (!entry.sensitive || !entry.literal || entry.empty) continue;
  const sanitizedEntry = afterByKey.get(entry.key);
  if (sanitizedEntry && sanitizedEntry._value === entry._value) {
    throw new Error(`Sanitization failed for secret key: ${entry.key}`);
  }
}

const rotationRequired = audit.diagnostics
  .filter((diagnostic) => diagnostic.code === 'ENV_SHARED_SECRET_ROTATION_REQUIRED')
  .map((diagnostic) => ({ key: diagnostic.key, line: diagnostic.line, shape: diagnostic.shape }));

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  source: path.basename(input),
  sourceSha256: createHash('sha256').update(text).digest('hex'),
  parserParity,
  summary: {
    lineCount: audit.lineCount,
    assignments: audit.assignments,
    uniqueKeys: audit.uniqueKeys,
    duplicateCount: audit.duplicateCount,
    malformedCount: audit.malformed.length,
    unresolvedReferenceCount: audit.unresolvedReferences.length,
    sensitiveKeyCount: audit.sensitiveKeyCount,
    literalSecretCount: audit.literalSecretCount,
    emptySecretCount: audit.emptySecretCount,
    counts: audit.counts,
  },
  duplicates: audit.duplicates,
  rotationRequired,
  diagnostics: audit.diagnostics,
  recommendations: [
    'Rotate every literal secret that appeared in the shared file before using the application again.',
    'Keep only non-secret defaults and secret references in committed environment examples.',
    'Remove earlier duplicate assignments so each environment key has one authoritative definition.',
    'Use the generated schema in CI and reject duplicate keys in production.',
    'Require signed runtime patches and signed last-known-good artifacts in production.',
    'Set APP_DEBUG=false and use the production compatibility profile for production deployments.',
  ],
};

const markdown = [
  '# RawNode Environment Audit',
  '',
  `Generated: ${report.generatedAt}`,
  '',
  '## Summary',
  '',
  `- Lines: ${report.summary.lineCount}`,
  `- Assignments: ${report.summary.assignments}`,
  `- Unique keys: ${report.summary.uniqueKeys}`,
  `- Duplicate keys: ${report.summary.duplicateCount}`,
  `- Malformed assignments: ${report.summary.malformedCount}`,
  `- Unresolved references: ${report.summary.unresolvedReferenceCount}`,
  `- Secret-classified keys: ${report.summary.sensitiveKeyCount}`,
  `- Literal secrets requiring rotation: ${report.rotationRequired.length}`,
  `- Empty optional secret values: ${report.summary.emptySecretCount}`,
  `- Parser parity: ${parserParity.ok ? 'pass' : 'fail'}`,
  '',
  '## Duplicate Keys',
  '',
  ...(report.duplicates.length
    ? report.duplicates.map((entry) => `- \`${entry.key}\` is assigned on lines ${entry.lines.join(', ')}; the final assignment wins.`)
    : ['No duplicate assignments were detected.']),
  '',
  '## Rotation Required',
  '',
  ...(rotationRequired.length
    ? rotationRequired.map((entry) => `- \`${entry.key}\` (line ${entry.line}, ${entry.shape || 'unknown shape'})`)
    : ['No literal secrets were detected.']),
  '',
  'The report intentionally contains key names and value shapes only. It never contains secret values.',
  '',
  '## Diagnostics',
  '',
  ...audit.diagnostics.map((diagnostic) => `- **${diagnostic.level.toUpperCase()} ${diagnostic.code}** — ${diagnostic.key ? `\`${diagnostic.key}\`: ` : ''}${diagnostic.message}`),
  '',
  '## Required Actions',
  '',
  ...report.recommendations.map((recommendation) => `- ${recommendation}`),
  '',
].join('\n');

await mkdir(envDirectory, { recursive: true });
await mkdir(examplesDirectory, { recursive: true });
await mkdir(reportDirectory, { recursive: true });
const sanitizedExample = `${sanitized.replace(/\n?$/, '\n')}`;
const serializedSchema = `${JSON.stringify(schema, null, 2)}\n`;
await writeFile(path.join(envDirectory, '.env.enterprise.example'), sanitizedExample, { mode: 0o644 });
await writeFile(path.join(envDirectory, 'enterprise.example.env'), sanitizedExample, { mode: 0o644 });
await writeFile(path.join(envDirectory, 'config-env.schema.json'), serializedSchema, 'utf8');
await writeFile(path.join(examplesDirectory, 'environment.enterprise.example'), sanitizedExample, { mode: 0o644 });
await writeFile(path.join(examplesDirectory, 'config-env.schema.json'), serializedSchema, 'utf8');
await writeFile(path.join(reportDirectory, 'env-audit.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
await writeFile(path.join(reportDirectory, 'env-audit.md'), markdown, 'utf8');
process.stdout.write(`${JSON.stringify({ ok: true, envDirectory, examplesDirectory, reportDirectory, summary: report.summary }, null, 2)}\n`);
