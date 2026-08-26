import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const fs = createRNFS({ audit: { enabled: false }, mounts: {
    local: { driver: 'memory', scheme: 'local' },
    cdn: { driver: 'cdn', baseUrl: 'https://cdn.example.test', network: { mode: 'strict', allowedHosts: ['cdn.example.test'], lookup: async () => [{ address: '93.184.216.34', family: 4 }] } },
    s3: { driver: 's3', bucket: 'bucket', region: 'us-east-1', credentials: { accessKeyId: 'test', secretAccessKey: 'test-secret' } },
  } });
  try {
    const snapshot = fs.capabilities();
    assert.equal(snapshot.cdn.readOnly, true);
    assert.equal(snapshot.local.readOnly, false);
    assert.ok(snapshot.s3.capabilities.includes('multipart'));
    assert.ok(snapshot.s3.capabilities.includes('presign'));
    const table = Object.entries(snapshot).map(([mount, value]) => ({
      mount, driver: value.driver, readOnly: value.readOnly,
      range: value.capabilities.includes('range.read'),
      conditionalWrite: value.capabilities.includes('conditional.write'),
      multipart: value.capabilities.includes('multipart'),
      atomicMove: value.capabilities.includes('atomic.move'),
    }));
    return { ok: true, table };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
