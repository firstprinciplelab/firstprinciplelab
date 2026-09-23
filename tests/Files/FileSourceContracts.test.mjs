import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('artifact workflow preserves review, sharing, acknowledgement, retention, and deletion', async () => {
  const source = await readFile(new URL(
    '../../app/Studio/Artifacts/Definitions/StudioArtifactWorkflowV1.js', import.meta.url,
  ), 'utf8');
  for (const state of [
    'UPLOAD_INTENT', 'CONTENT_RECEIVED', 'TYPE_VALIDATION', 'INTEGRITY_VERIFICATION',
    'SECURITY_SCAN', 'CLASSIFICATION', 'INTERNAL_REVIEW', 'CLIENT_SHARE_APPROVAL',
    'CLIENT_AVAILABLE', 'CLIENT_ACKNOWLEDGED', 'RETAINED', 'DELETED',
  ]) assert.match(source, new RegExp(`\\b${state}\\b`));
  assert.match(source, /approve_internal_review/);
  assert.match(source, /publish_to_client/);
  assert.match(source, /request_revision/);
});

test('artifact routes precede the generic Studio section routes', async () => {
  const studio = await readFile(new URL('../../routes/studio.js', import.meta.url), 'utf8');
  const artifacts = await readFile(new URL('../../routes/artifacts.js', import.meta.url), 'utf8');
  assert.ok(studio.indexOf('registerArtifactRoutes(Router)') < studio.indexOf("Router.group({"));
  assert.match(artifacts, /multipart: true/);
  assert.match(artifacts, /clientIsolated: true/);
  assert.match(artifacts, /file-downloads/);
});
