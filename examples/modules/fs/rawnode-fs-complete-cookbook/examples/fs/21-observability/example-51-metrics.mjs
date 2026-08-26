import assert from 'node:assert/strict';
import { createRNFS, MemoryMetadata } from '#fs';
import { runMain } from '#cookbook/main.mjs';

class FailingMetadata extends MemoryMetadata {
  constructor(){ super(); this.fail=true; }
  async upsert(record,options){ if(this.fail){this.fail=false; throw Object.assign(new Error('metadata unavailable'),{code:'EXAMPLE_METADATA_DOWN'});} return super.upsert(record,options); }
}

export async function run() {
  const fs=createRNFS({ audit:{enabled:false}, metrics:{historyLimit:64,maxSeries:128}, metadata:new FailingMetadata(), mounts:{ memory:{driver:'memory'} } });
  try {
    await assert.rejects(fs.write('memory://memory/partial.txt','partial'), (error)=>error.code==='RNFS_PARTIAL_COMMIT' && error.committed===true);
    await fs.write('memory://memory/ok.txt','metrics');
    const stream=await fs.read('memory://memory/ok.txt'); for await (const _ of stream) {}
    const snapshot=fs.snapshotMetrics();
    const text=fs.prometheusMetrics({prefix:'rawnode_fs'});
    assert.match(text,/rawnode_fs_operations_total/);
    assert.equal(Object.keys(snapshot.counters).some((key)=>key.startsWith('partial_failures_total')),true);
    assert.equal(Object.keys(snapshot.gauges).some((key)=>key.startsWith('operations_active')),true);
    return { ok:true, snapshot, prometheus:text.split('\n').filter(Boolean).slice(0,16), labels:'bounded to op, mount, driver, code, state, result; no URI or user ID labels', includes:['operation count','active operations','duration p50/p95/p99','queue time','transferred bytes','partial failures','reconciliation pending','audit failures when present'] };
  } finally { await fs.close(); }
}
await runMain(import.meta.url, run);
