import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { s3Configuration } from './example-42-s3-driver.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const configuration = s3Configuration();
  const missing = ['bucket', 'credentials.accessKeyId', 'credentials.secretAccessKey'].filter((key) => {
    const value = key.split('.').reduce((current, part) => current?.[part], configuration);
    return !value;
  });
  if (missing.length) return { ok: true, skipped: true, validation: 'External-provider validation required', missing };
  const fs = createRNFS({ audit: { enabled: false }, mounts: { s3: configuration } });
  const uri = `s3://s3/rnfs-live/${Date.now()}-probe.txt`;
  const copy = `${uri}.copy`;
  try {
    await fs.init();
    await fs.write(uri, 'live-probe', { contentLength: 10, contentType: 'text/plain', ifNoneMatch: '*' });
    assert.equal(await fs.getText(uri, { maxBytes: 64 }), 'live-probe');
    const stat = await fs.stat(uri);
    const list = await fs.list('s3://s3/rnfs-live', { limit: 20 });
    const signed = await fs.presign(uri, { method: 'GET', expiresIn: 60 });
    const multipart = await fs.createMultipart(`${uri}.multipart`, { contentType: 'text/plain' });
    const part = await fs.uploadPart(`${uri}.multipart`, 1, { uploadId: multipart.uploadId, input: 'part-one', contentLength: 8 });
    await fs.completeMultipart(`${uri}.multipart`, { uploadId: multipart.uploadId, parts: [part] });
    await fs.copy(uri, copy);
    await fs.remove(copy);
    await fs.remove(`${uri}.multipart`);
    await fs.remove(uri);
    return { ok: true, skipped: false, stat, listed: list.items.length, signed: Boolean(signed.url) };
  } finally {
    await fs.close();
  }
}

await runMain(import.meta.url, run);
