#!/usr/bin/env node
'use strict';

import { bootFirstPrincipleLabFiles } from '../app/Files/Runtime/FileRuntime.js';

const runtime = await bootFirstPrincipleLabFiles();
const engagementIndex = process.argv.indexOf('--engagement');
const engagementId = engagementIndex >= 0 ? process.argv[engagementIndex + 1] : null;
const handoffs = await runtime.repository.listHandoffs(
  engagementId ? { engagementId } : {},
);
console.log(JSON.stringify({
  count: handoffs.length,
  handoffs: handoffs.map((item) => ({
    id: item.id, engagementId: item.engagementId, state: item.state,
    manifestFingerprint: item.manifestFingerprint,
    generatedAssetId: item.generatedAssetId,
    generatedVersionId: item.generatedVersionId,
    updatedAt: item.updatedAt,
  })),
}, null, 2));
