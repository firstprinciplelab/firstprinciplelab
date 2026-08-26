import assert from 'node:assert/strict';
import { createTestRNFS, collectStream, readableFrom } from '#fs/testing/index.js';
import { runMain } from '#cookbook/main.mjs';
export async function run(){
 const fs=createTestRNFS({operation:{idFactory:()=> 'deterministic-id'}});
 try{
  await fs.write('memory://memory/test/a.txt',readableFrom('memory-test'),{metadata:{fixture:true}});
  const firstStream=await fs.read('memory://memory/test/a.txt');
  await assert.rejects(collectStream(firstStream,{maxBytes:64}), (error)=>error.code==='RNFS_BAD_REQUEST');
  const bytes=await fs.getBuffer('memory://memory/test/a.txt',{maxBytes:64});
  assert.equal(bytes.toString(),'memory-test');
  const metadata=await fs.getMetadata('memory://memory/test/a.txt');
  assert.equal(metadata.customMeta.fixture,true);
  return{ok:true,isolated:true,memory:true,metadata:'MemoryMetadata',helpers:['createTestRNFS','collectStream','readableFrom'],sourceGap:'collectStream currently passes an options object to readStreamBuffer where the current utility expects maxBytes as its second positional argument; this example verifies the defect and uses RNFS.getBuffer() as the bounded public workaround',externalProvider:false};
 }finally{await fs.close();}
}
await runMain(import.meta.url,run);
