import assert from 'node:assert/strict';
import { MemoryDriver } from '#fs';
import { runMain } from '#cookbook/main.mjs';
async function collect(stream){const chunks=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));return Buffer.concat(chunks);}
export async function runDriverConformance(createDriver){const driver=await createDriver();try{await driver.boot?.();await driver.write({path:'/a.txt',key:'a.txt',stream:(await import('node:stream')).Readable.from(['a']),overwrite:true});assert.equal((await collect(await driver.read({path:'/a.txt',key:'a.txt'}))).toString(),'a');assert.equal(await driver.exists({path:'/a.txt',key:'a.txt'}),true);assert.equal((await driver.stat({path:'/a.txt',key:'a.txt'})).type,'file');const list=await driver.list({path:'/',prefix:'',limit:10});assert.equal(list.items.length>=1,true);await driver.copy({srcPath:'/a.txt',dstPath:'/b.txt',srcKey:'a.txt',dstKey:'b.txt'});await driver.remove({path:'/a.txt',key:'a.txt'});assert.equal(await driver.exists({path:'/a.txt',key:'a.txt'}),false);return{ok:true,driver:driver.name,capabilities:driver.describe()};}finally{await driver.close?.();}}
export async function run(){return runDriverConformance(async()=>new MemoryDriver({name:'application-custom-memory'}));}
await runMain(import.meta.url,run);
