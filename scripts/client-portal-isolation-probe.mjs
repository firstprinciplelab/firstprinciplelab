#!/usr/bin/env node
'use strict';

import MemoryStudioRepository from '../app/Studio/Persistence/MemoryStudioRepository.js';
import ClientPortalProjectionCompiler from '../app/Studio/Runtime/ClientPortalProjectionCompiler.js';
import { createStudioEngagement } from '../app/Studio/Contracts/StudioEngagement.js';
import { createStudioRecord } from '../app/Studio/Contracts/StudioRecord.js';

const repository = new MemoryStudioRepository();
const compiler = new ClientPortalProjectionCompiler();
const now = new Date().toISOString();
const engagement = createStudioEngagement({
  id: 'eng-isolation-probe',
  organizationId: 'fpl-main',
  clientOrganizationId: 'client-a',
  title: 'Isolation probe',
  createdBy: 'operator',
  createdAt: now,
});
await repository.createEngagement(engagement);
await repository.createRecord(createStudioRecord({
  id: 'internal-record',
  engagementId: engagement.id,
  organizationId: 'fpl-main',
  type: 'RISK',
  title: 'Internal risk',
  body: 'Must never enter the portal.',
  visibility: 'INTERNAL',
  createdBy: 'operator',
  createdAt: now,
}));
await repository.createRecord(createStudioRecord({
  id: 'client-record',
  engagementId: engagement.id,
  organizationId: 'fpl-main',
  clientOrganizationId: 'client-a',
  type: 'MILESTONE',
  title: 'Shared milestone',
  body: 'Visible to client A.',
  visibility: 'CLIENT',
  createdBy: 'operator',
  createdAt: now,
}));
const projection = compiler.compile({
  engagement,
  records: await repository.listRecords(engagement.id),
  actor: {
    id: 'client-a-user',
    authenticated: true,
    organizationId: 'client-a',
    roles: ['client.owner'],
    permissions: [],
  },
});
if (JSON.stringify(projection).includes('Must never enter the portal.')) {
  throw new Error('Client projection leaked an internal record.');
}
console.log(JSON.stringify({ status: 'PASS', fingerprint: projection.fingerprint }, null, 2));
