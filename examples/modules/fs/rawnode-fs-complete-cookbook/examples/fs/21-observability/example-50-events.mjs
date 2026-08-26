import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export const RNFS_EVENTS = Object.freeze([
  'fs:ready','fs:operation:start','fs:operation:success','fs:operation:error',
  'fs:object:written','fs:object:removed','fs:multipart:completed','fs:multipart:aborted','fs:reconciliation:required',
]);

export async function run() {
  const fs=createRNFS({ audit:{enabled:false}, mounts:{ memory:{driver:'memory'} } });
  const captured=[];
  const listener=(name)=>(payload)=>captured.push({name,payload});
  const registrations=RNFS_EVENTS.map((name)=>[name,listener(name)]);
  for (const [name,fn] of registrations) fs.on(name,fn);
  try {
    await fs.init();
    await fs.write('memory://memory/events/a.txt','event');
    await fs.remove('memory://memory/events/a.txt');
    const names=new Set(captured.map((entry)=>entry.name));
    for (const name of ['fs:ready','fs:operation:start','fs:operation:success','fs:object:written','fs:object:removed']) assert.equal(names.has(name),true,name);
    const objectEvent=captured.find((entry)=>entry.name==='fs:object:written').payload;
    assert.equal(objectEvent.schemaVersion,1);
    assert.equal('operationId' in objectEvent,true);
    return { ok:true, exactNames:RNFS_EVENTS, captured:[...names], timing:{ operationStart:'after admission and before driver call', operationSuccess:'after operation completion/stream end', operationError:'after normalized failure', objectWritten:'after object, metadata, and audit commit', objectRemoved:'after delete, metadata delete, and audit', multipart:'after driver completion/abort', reconciliation:'when dependent state requires repair' }, guarantee:'in-process best effort; listener failures are isolated unless events.failurePolicy=error', redaction:'operation events omit object contents and full subject by default' };
  } finally {
    for (const [name,fn] of registrations) fs.off(name,fn);
    assert.equal(RNFS_EVENTS.reduce((sum,name)=>sum+fs.listenerCount(name),0),0);
    await fs.close();
  }
}
await runMain(import.meta.url, run);
