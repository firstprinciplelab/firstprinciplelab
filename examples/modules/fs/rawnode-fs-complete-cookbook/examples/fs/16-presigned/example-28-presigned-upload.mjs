import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

function tenantObject(tenantId, fileName) {
  const safeTenant = String(tenantId).replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeName = String(fileName).split('/').pop().replace(/[^a-zA-Z0-9._-]/g, '-');
  return `tenants/${safeTenant}/incoming/${safeName}`;
}

export async function run() {
  const fs = createRNFS({ audit:{ enabled:false }, mounts:{ uploads:{ driver:'s3', scheme:'s3', bucket:'rnfs-cookbook', region:'us-east-1', credentials:{ accessKeyId:'test-access', secretAccessKey:'test-secret' } } } });
  try {
    const key = tenantObject('tenant-a', '../../invoice.pdf');
    const result = await fs.presign(`s3://uploads/${key}`, { method:'PUT', expiresIn:120, headers:{ 'content-type':'application/pdf' }, authContext:{ userId:'u1', tenantId:'tenant-a' }, tenantId:'tenant-a' });
    const parsed = new URL(result.url);
    assert.equal(parsed.searchParams.get('X-Amz-Expires'), '120');
    assert.equal(key, 'tenants/tenant-a/incoming/invoice.pdf');
    return { ok:true, method:'PUT', constrainedKey:key, contentType:'application/pdf', postUploadRequirements:['stat','verify expected SHA-256','set or reconcile metadata'] };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
