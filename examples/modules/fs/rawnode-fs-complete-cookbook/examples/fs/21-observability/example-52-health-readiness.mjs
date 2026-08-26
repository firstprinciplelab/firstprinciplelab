import assert from 'node:assert/strict';
import { createRNFS, MemoryDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';

class DegradedDriver extends MemoryDriver { async healthCheck(){ return {ok:false,state:'degraded',reason:'injected'}; } }
class ReadOnlyMemory extends MemoryDriver { constructor(){ super({readOnly:true}); this.readOnly=true; } async healthCheck(){ return {ok:true,state:'read-only',readOnly:true}; } }

export async function run() {
  const fs=createRNFS({ audit:{enabled:false}, mounts:{ ready:{driver:'memory'}, readonly:{driver:'memory',instance:new ReadOnlyMemory()}, degraded:{driver:'memory',instance:new DegradedDriver()} } });
  try {
    await fs.init();
    const health=await fs.health();
    assert.equal(health.live,true);
    assert.equal(health.ready,false);
    assert.equal(health.degraded,true);
    assert.equal(health.mounts.ready.state,'ready');
    assert.equal(health.mounts.readonly.state,'read-only');
    assert.equal(health.mounts.degraded.ok,false);
    return { ok:true, health, disabledMount:'provider excludes explicitly disabled optional mounts before engine construction', incompleteCloudMount:'provider rejects or auto-disables optional incomplete configuration; required/default mounts fail fast', probingDisabled:'engine healthCheck does not create objects', probeTimeout:'provider wraps configured probes in a bounded timeout', redaction:'provider diagnostics redact credential-shaped keys', note:'Health probes must use read-only checks or delete bounded probe objects in a finally block.' };
  } finally { await fs.close(); }
}
await runMain(import.meta.url, run);
