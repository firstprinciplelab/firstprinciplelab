import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { GCSDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const escaped = String(pem).replace(/\n/g, '\\n');
  const driver = new GCSDriver({ bucket: 'rnfs-docs', clientEmail: 'rnfs@example.iam.gserviceaccount.com', privateKey: escaped });
  try {
    assert.equal(driver.privateKey.includes('\\n'), false);
    const signed = await driver.presignAsync({ method: 'GET', key: 'docs/report.pdf', expiresIn: 60 });
    assert.match(signed.url, /^https:\/\/storage\.googleapis\.com\/rnfs-docs\/docs\/report\.pdf/);
    assert.match(signed.url, /X-Goog-Signature=/);
    for (const capability of ['read','write','list','stat','presign','conditional.write','versioning.provider']) assert.equal(driver.supports(capability), true);
    return {
      ok: true,
      validation: 'Signing and configuration verified; external-provider validation required',
      authentication: 'GOOG4-RSA-SHA256 service-account signing',
      preconditions: ['ifMatch','ifNoneMatch','ifGenerationMatch','ifGenerationNotMatch'],
      liveWorkflow: ['upload','download','list','stat/provider generation','remove'],
    };
  } finally { await driver.close(); }
}
await runMain(import.meta.url, run);
