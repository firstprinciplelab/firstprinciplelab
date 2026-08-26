import assert from 'node:assert/strict';
import { S3Driver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export function s3Configuration(env = process.env) {
  return {
    driver: 's3',
    bucket: env.AWS_BUCKET,
    region: env.AWS_REGION || 'us-east-1',
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      sessionToken: env.AWS_SESSION_TOKEN || undefined,
    },
    requireContentLength: true,
  };
}

export async function run() {
  const driver = new S3Driver({
    bucket: 'rnfs-documentation-only',
    region: 'us-east-1',
    accessKeyId: 'EXAMPLE_ACCESS_KEY',
    secretAccessKey: 'example-secret-never-use-in-production',
  });
  try {
    const signed = driver.presign({ method: 'GET', key: 'manual/report.pdf', expiresIn: 60 });
    assert.match(signed.url, /^https:\/\/rnfs-documentation-only\.s3\.us-east-1\.amazonaws\.com\//);
    assert.match(signed.url, /X-Amz-Signature=/);
    assert.equal(signed.url.includes(driver.secretAccessKey), false);
    for (const capability of ['read', 'write', 'list', 'stat', 'presign', 'conditional.write', 'multipart', 'copy']) {
      assert.equal(driver.supports(capability), true, capability);
    }
    return {
      ok: true,
      validation: 'External-provider validation required',
      offlineVerified: ['constructor validation', 'SigV4 presign', 'capability contract', 'secret non-disclosure'],
      liveWorkflow: ['write', 'read', 'list', 'stat', 'conditional write', 'multipart', 'copy', 'remove', 'close'],
      warning: 'ETag is provider metadata and is not universally a content hash.',
    };
  } finally {
    await driver.close();
  }
}

await runMain(import.meta.url, run);
