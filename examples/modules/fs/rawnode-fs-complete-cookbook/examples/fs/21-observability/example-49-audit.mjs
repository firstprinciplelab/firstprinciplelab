import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createRNFS } from '#fs';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  return withTemporaryDirectory(async (root) => {
    const auditDir=path.join(root,'audit');
    const fs=createRNFS({
      audit:{ enabled:true, dir:auditDir, fsync:false, maxQueueItems:8, maxQueueBytes:64*1024, maxEventBytes:4096, overflow:'reject' },
      mounts:{ local:{ driver:'local', root:path.join(root,'objects'), fsync:false } },
    });
    try {
      await fs.write('local://local/docs/a.txt','secret-object-content',{ tenantId:'tenant-a', authContext:{ userId:'user-1' }, correlationId:'corr-1' });
      await fs.remove('local://local/docs/a.txt',{ tenantId:'tenant-a', authContext:{ userId:'user-1' }, correlationId:'corr-1' });
      await fs.audit.flush();
      const report=await fs.audit.verify();
      assert.equal(report.ok,true);
      const log=await readFile(path.join(auditDir,'audit.log'),'utf8');
      assert.match(log,/"type":"write"/);
      assert.match(log,/"actor":"user-1"/);
      assert.equal(log.includes('secret-object-content'),false);
      const snapshot=fs.audit.snapshot();
      assert.equal(snapshot.queueDepth,0);
      return { ok:true, actor:true, tenantContext:'tenant is retained in operation events; mutation audit record contains actor, operationId, object identity and size', successRecords:2, failureBehavior:'Core operation failures emit fs:operation:error; mutation audit records are post-commit only', redaction:true, queue:snapshot, tamperChain:report };
    } finally { await fs.close(); }
  },'rnfs-audit-');
}
await runMain(import.meta.url, run);
