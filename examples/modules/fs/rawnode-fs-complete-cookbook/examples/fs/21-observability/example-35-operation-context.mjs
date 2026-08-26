import assert from 'node:assert/strict';
import { OperationContext } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const controller = new AbortController();
  const parent = new OperationContext({
    operationId:'op-root', requestId:'req-1', correlationId:'corr-1', operation:'copy', subject:'local://a -> memory://b',
    authContext:{ userId:'actor-1', tenantId:'tenant-1' }, timeoutMs:5000, signal:controller.signal, idempotencyKey:'idem-1', metadata:{ route:'archive' }, mutation:true,
  });
  const read = parent.child({ operationId:'op-read', operation:'read', subject:'local://a' });
  const write = parent.child({ operationId:'op-write', operation:'write', subject:'memory://b' });
  assert.equal(read.parentOperationId, 'op-root'); assert.equal(write.rootOperationId, 'op-root');
  assert.equal(read.correlationId, 'corr-1'); assert.equal(write.tenantId, 'tenant-1');
  const snapshot = { parent:parent.toJSON(), read:read.toJSON(), write:write.toJSON() };
  read.close(); write.close(); parent.close();
  return { ok:true, snapshot };
}

await runMain(import.meta.url, run);
