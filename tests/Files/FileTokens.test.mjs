import test from 'node:test';
import assert from 'node:assert/strict';
import UploadIntentTokenService from '../../app/Files/Security/UploadIntentTokenService.js';
import DownloadIntentTokenService from '../../app/Files/Security/DownloadIntentTokenService.js';

test('upload token is actor, organization, asset, and version bound', () => {
  const service = new UploadIntentTokenService('upload-token-secret-long-enough');
  const created = service.issue({
    assetId: 'asset-1', versionId: 'version-1', actorId: 'actor-1', organizationId: 'org-1',
  });
  assert.equal(service.verify(created.token, {
    assetId: 'asset-1', versionId: 'version-1', actorId: 'actor-1', organizationId: 'org-1',
  }).digest, created.digest);
  assert.throws(() => service.verify(created.token, { actorId: 'actor-2' }));
});

test('download token cannot cross sessions or organizations', () => {
  const service = new DownloadIntentTokenService('download-token-secret-long-enough');
  const created = service.issue({
    intentId: 'intent-1', assetId: 'asset-1', versionId: 'version-1',
    actorId: 'actor-1', organizationId: 'org-1', sessionId: 'session-1',
  });
  assert.equal(service.verify(created.token, {
    intentId: 'intent-1', actorId: 'actor-1', organizationId: 'org-1', sessionId: 'session-1',
  }).intentId, 'intent-1');
  assert.throws(() => service.verify(created.token, { sessionId: 'session-2' }));
});
