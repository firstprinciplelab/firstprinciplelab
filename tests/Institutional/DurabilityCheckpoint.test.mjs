'use strict';

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import DurabilityCheckpoint from '../../app/Identity/Commissioning/DurabilityCheckpoint.js';

test('durability checkpoint matches equivalent state across runtime restart', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'fpl-checkpoint-'));
  const state = {
    account: { id: 'account-1', status: 'ACTIVE', credentialVersion: 1 },
    workflow: { id: 'workflow-1', subjectId: 'FPL-TR-2026-001', state: 'APPROVED', version: 9 },
  };

  const runtime = {
    identityService: {
      findAccountByEmail() { return state.account; },
    },
    workflowService: {
      findInstanceBySubject() { return state.workflow; },
    },
  };

  const checkpoint = new DurabilityCheckpoint({
    directory,
    ownerEmail: 'owner@example.test',
    workflowSubjectId: 'FPL-TR-2026-001',
  });

  await checkpoint.prepare(runtime);
  const result = await checkpoint.verify(runtime);

  assert.equal(result.matches, true);
});
