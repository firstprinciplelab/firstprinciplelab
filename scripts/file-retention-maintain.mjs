#!/usr/bin/env node
'use strict';

import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

const apply = process.argv.includes('--apply');
const reasonIndex = process.argv.indexOf('--reason');
const reason = reasonIndex >= 0 ? String(process.argv[reasonIndex + 1] || '') : '';
const runtime = await bootFirstPrincipleLabFiles();
const due = await runtime.retention.plan();

if (!apply) {
  console.log(JSON.stringify({ mode: 'dry-run', due: due.map(({ asset, version }) => ({
    assetId: asset.id, versionId: version.id, state: version.state,
    retentionUntil: asset.retentionUntil,
  })) }, null, 2));
  process.exit(0);
}
if (reason.length < 30) {
  throw new Error('--reason must contain at least 30 characters when applying retention deletion.');
}
const actor = {
  id: 'fpl-file-retention-operator',
  name: 'First Principle Lab File Retention Operator',
  organizationId: runtime.config.institutionOrganizationId,
  roles: ['file.system', 'workflow.administrator', 'studio.artifact-governance'],
  permissions: ['studio.files.**', 'studio.artifacts.**'],
  authenticated: true,
};
const results = [];
for (const item of due.slice(0, runtime.config.retention.deleteBatch)) {
  results.push(await runtime.retention.apply(item, actor, reason));
}
console.log(JSON.stringify({ mode: 'apply', applied: results.length }, null, 2));
