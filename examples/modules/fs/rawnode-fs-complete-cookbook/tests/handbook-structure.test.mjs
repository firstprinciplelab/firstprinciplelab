import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const expected = [
  'Source Audit and Canonical RNFS Runtime Map',
  'Public Imports, Exports, Bindings, and Compatibility Aliases',
  'RNFS Engine vs. Storage Manager vs. Disk vs. Tenant Storage',
  'Environment and Dotenv Layering',
  '60-Second Quick Start',
  'Standalone Local and Memory Examples',
  'URI, Mount, and Capability Examples',
  'Streaming, Backpressure, and Bounded Read Examples',
  'Framework Provider, Facade, and Application Helper Examples',
  'Named Disk and Tenant Examples',
  'Core File Operation Examples',
  'Listing, Range, Conditional, and Integrity Examples',
  'Metadata and RawMongo Examples',
  'Policy, Auth, Access, and Permission Examples',
  'Public Storage Link Examples',
  'HTTP Upload and Download Examples',
  'Presigned and Multipart Examples',
  'Transfer, Partial Failure, and Reconciliation Examples',
  'Encryption and Key Management Examples',
  'Cloud and Remote Driver Examples',
  'Events, Audit, Metrics, Health, and Diagnostics',
  'Console Command Examples',
  'Faker and RNFS Fixture Examples',
  'Testing and Failure-Injection Examples',
  'Complete Public Media Library',
  'Complete Enterprise Storage Vault',
  'Production Configuration and Deployment',
  'API-to-Example Index',
  'Validation Status and External Requirements',
  'Final Usage Checklist',
];

test('handbook uses the exact required 30-section structure', async () => {
  const source = await readFile('docs/HANDBOOK.md', 'utf8');
  const actual = [...source.matchAll(/^## (\d+)\. (.+)$/gm)].map((match) => ({ number: Number(match[1]), title: match[2] }));
  assert.equal(actual.length, 30);
  assert.deepEqual(actual.map((entry) => entry.number), Array.from({ length: 30 }, (_, index) => index + 1));
  assert.deepEqual(actual.map((entry) => entry.title), expected);
  assert.ok(source.indexOf('## 5. 60-Second Quick Start') < source.indexOf('## 6. Standalone Local and Memory Examples'));
});
