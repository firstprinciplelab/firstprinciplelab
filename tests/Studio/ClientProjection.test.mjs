import test from 'node:test';
import assert from 'node:assert/strict';
import ClientPortalProjectionCompiler from '../../app/Studio/Runtime/ClientPortalProjectionCompiler.js';

test('Client projection includes only client-visible records for the same organization', () => {
  const compiler = new ClientPortalProjectionCompiler();
  const engagement = {
    id: 'eng-1',
    title: 'Engagement',
    summary: 'Summary',
    state: 'CLIENT_REVIEW',
    version: 3,
    clientOrganizationId: 'client-a',
    updatedAt: '2026-08-30T00:00:00.000Z',
  };
  const records = [
    {
      id: 'internal',
      engagementId: 'eng-1',
      type: 'RISK',
      title: 'Internal',
      body: 'Private',
      visibility: 'INTERNAL',
      clientOrganizationId: null,
      version: 1,
    },
    {
      id: 'shared',
      engagementId: 'eng-1',
      type: 'DELIVERABLE',
      title: 'Shared',
      body: 'Visible',
      visibility: 'CLIENT',
      clientOrganizationId: 'client-a',
      version: 1,
    },
    {
      id: 'other-client',
      engagementId: 'eng-1',
      type: 'DELIVERABLE',
      title: 'Other',
      body: 'Never visible',
      visibility: 'CLIENT',
      clientOrganizationId: 'client-b',
      version: 1,
    },
  ];
  const projection = compiler.compile({ engagement, records });
  assert.equal(projection.deliverables.length, 1);
  assert.equal(projection.deliverables[0].id, 'shared');
  assert.doesNotMatch(JSON.stringify(projection), /Private|Never visible/);
});
