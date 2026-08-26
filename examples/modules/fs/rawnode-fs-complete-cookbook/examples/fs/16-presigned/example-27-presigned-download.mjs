import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

function redactSignedUrl(url) { const parsed = new URL(url); return `${parsed.origin}${parsed.pathname}?[signed-query-redacted]`; }

export async function run() {
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ archive:{ driver:'s3', scheme:'s3', bucket:'rnfs-cookbook', region:'us-east-1', credentials:{ accessKeyId:'test-access', secretAccessKey:'test-secret' } } } });
  try {
    const result = await fs.presign('s3://archive/reports/2026.pdf', { method:'GET', expiresIn:60, query:{ 'response-content-disposition':'attachment; filename="report-2026.pdf"' }, authContext:{ roles:['admin'] } });
    const parsed = new URL(result.url);
    assert.equal(parsed.searchParams.get('X-Amz-Expires'), '60');
    assert.ok(parsed.searchParams.has('X-Amz-Signature'));
    const redacted = redactSignedUrl(result.url);
    assert.equal(redacted.includes('X-Amz-Signature'), false);
    return { ok:true, method:'GET', expiresIn:60, loggedUrl:redacted, rawUrlIntentionallyOmitted:true };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
