import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { FaultInjectionDriver } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const delayed=new FaultInjectionDriver(new MemoryDriver(),{write:{delayMs:40}});
  const fs=createRNFS({ audit:{enabled:false}, execution:{maxConcurrent:1,maxQueued:2,historyLimit:2}, mounts:{memory:{driver:'memory',instance:delayed}} });
  let first=null; let second=null;
  try {
    first=fs.write('memory://memory/a.txt','a',{correlationId:'visible-correlation',authContext:{userId:'private-user'}});
    await new Promise((resolve)=>setImmediate(resolve));
    second=fs.write('memory://memory/b.txt','b');
    await new Promise((resolve)=>setImmediate(resolve));
    const during=fs.executionSnapshot();
    assert.equal(during.active.length,1);
    assert.equal(during.admission.current.queued,1);
    assert.equal(during.active[0].subject,undefined);
    await Promise.all([first,second]);
    await fs.exists('memory://memory/a.txt');
    const after=fs.executionSnapshot();
    assert.equal(after.history.length,2);
    return {ok:true,during,after,historyBound:2,redaction:{subjectOmitted:true,principalIdPresent:true},sourceGap:'The current execution snapshot omits subject/URI by default but retains principalId. Treat the endpoint as privileged and consider a future redacted-principal option.'};
  } finally { await Promise.allSettled([first,second].filter(Boolean)); await fs.close({abortActive:true}); }
}
await runMain(import.meta.url,run);
