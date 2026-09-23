import test from 'node:test';
import assert from 'node:assert/strict';
import ClientPortalAuditProjectionCompiler from '../../app/Studio/Runtime/ClientPortalAuditProjectionCompiler.js';

const engagement = { id: 'eng-1', clientOrganizationId: 'client-a' };

test('client audit projection excludes internal audit and other organizations', () => {
  const compiler = new ClientPortalAuditProjectionCompiler();
  const projection = compiler.compile({
    engagement,
    records: [{
      id: 'record-1', engagementId: 'eng-1', clientOrganizationId: 'client-a',
      visibility: 'CLIENT', type: 'CLIENT_MESSAGE', title: 'Visible', status: 'COMMITTED',
      createdBy: 'user-a', createdAt: '2026-08-30T00:00:00.000Z', version: 1,
    }],
    audit: [
      {
        id: 'audit-visible', engagementId: 'eng-1', clientOrganizationId: 'client-a',
        visibility: 'CLIENT', action: 'studio.client.message.created', summary: 'Visible',
        actorId: 'user-a', at: '2026-08-30T00:01:00.000Z',
      },
      {
        id: 'audit-internal', engagementId: 'eng-1', clientOrganizationId: 'client-a',
        visibility: 'INTERNAL', action: 'studio.client.message.created', summary: 'Internal',
        actorId: 'operator', at: '2026-08-30T00:02:00.000Z',
      },
      {
        id: 'audit-other', engagementId: 'eng-1', clientOrganizationId: 'client-b',
        visibility: 'CLIENT', action: 'studio.client.message.created', summary: 'Other',
        actorId: 'user-b', at: '2026-08-30T00:03:00.000Z',
      },
    ],
  });
  assert.equal(projection.items.length, 2);
  assert.doesNotMatch(JSON.stringify(projection), /Internal|Other/);
});
