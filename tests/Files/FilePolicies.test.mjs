import test from 'node:test';
import assert from 'node:assert/strict';
import FileClassificationPolicy from '../../app/Files/Security/FileClassificationPolicy.js';
import FilePreviewPolicy from '../../app/Files/Security/FilePreviewPolicy.js';
import ContentPolicyScanner from '../../app/Files/Scanning/ContentPolicyScanner.js';
import { Readable } from 'node:stream';

test('classification and preview policies fail closed', async () => {
  const classification = new FileClassificationPolicy({
    default: 'CLIENT_CONFIDENTIAL', clientShareable: ['PUBLIC', 'CLIENT_CONFIDENTIAL'],
  });
  assert.equal(classification.assertClientShareable('CLIENT_CONFIDENTIAL'), 'CLIENT_CONFIDENTIAL');
  assert.throws(() => classification.assertClientShareable('SECURITY_SENSITIVE'));

  const preview = new FilePreviewPolicy({ maxBytes: 1024, inlineMimeTypes: ['image/png'] });
  assert.equal(preview.evaluate({ detectedMimeType: 'image/png', bytes: 100 }).allowed, true);
  assert.equal(preview.evaluate({ detectedMimeType: 'text/html', bytes: 100 }).allowed, false);

  const scanner = new ContentPolicyScanner();
  const result = await scanner.scan({
    version: { detectedMimeType: 'text/plain' },
    openStream: async () => Readable.from(Buffer.from('<script>alert(1)</script>')),
  });
  assert.equal(result.status, 'FAIL');
});
