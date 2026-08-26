import assert from 'node:assert/strict';
import { AzureBlobDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const accountKey = Buffer.alloc(32, 7).toString('base64');
  const driver = new AzureBlobDriver({ account: 'rnfsexample', container: 'private', accountKey });
  try {
    const download = driver.presign({ method: 'GET', key: 'vault/report.bin', expiresIn: 60 });
    const upload = driver.presign({ method: 'PUT', key: 'vault/report.bin', expiresIn: 60 });
    assert.match(download.url, /^https:\/\/rnfsexample\.blob\.core\.windows\.net\/private\/vault\/report\.bin/);
    assert.match(download.url, /sig=/);
    assert.match(upload.url, /sp=cw|sp=wc/);
    const multipart = await driver.createMultipart({ key: 'vault/large.bin' });
    const aborted = await driver.abortMultipart({ key: 'vault/large.bin', uploadId: multipart.uploadId });
    assert.equal(aborted.aborted, false);
    assert.equal(aborted.cleanup, 'provider-expiration');
    for (const capability of ['read','write','list','stat','presign','multipart.create','multipart.uploadPart','multipart.complete','multipart.abort']) assert.equal(driver.supports(capability), true);
    return {
      ok: true,
      validation: 'SAS and block-session behavior verified; external-provider validation required',
      liveWorkflow: ['block upload','block-list completion','list','read','remove'],
      abortSemantics: aborted,
    };
  } finally { await driver.close(); }
}
await runMain(import.meta.url, run);
