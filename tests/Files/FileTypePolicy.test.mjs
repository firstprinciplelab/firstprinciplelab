import test from 'node:test';
import assert from 'node:assert/strict';
import FileTypePolicy from '../../app/Files/Security/FileTypePolicy.js';

test('file type policy detects PDF and rejects executable signatures', () => {
  const policy = new FileTypePolicy({
    allowedMimeTypes: ['application/pdf'],
    blockedExtensions: ['exe'],
  });
  const pdf = policy.inspect({
    originalName: 'report.pdf',
    declaredMimeType: 'application/pdf',
    prefix: Buffer.from('%PDF-1.7\n'),
  });
  assert.equal(pdf.detectedMimeType, 'application/pdf');
  assert.throws(() => policy.inspect({
    originalName: 'malware.pdf',
    declaredMimeType: 'application/pdf',
    prefix: Buffer.from([0x4d, 0x5a, 0, 0]),
  }));
});
