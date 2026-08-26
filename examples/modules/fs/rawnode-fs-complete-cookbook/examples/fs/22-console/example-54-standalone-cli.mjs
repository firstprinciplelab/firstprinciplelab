import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { withTemporaryDirectory } from '#cookbook/temp.mjs';
import { runMain } from '#cookbook/main.mjs';
const exec=promisify(execFile);
const packageRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../vendor/rawnode-fs');
const cli=path.join(packageRoot,'bin/rnfs.js');
async function command(args,cwd){ const result=await exec(process.execPath,[cli,...args],{cwd}); return result.stdout.trim(); }

export async function run(){
 return withTemporaryDirectory(async(root)=>{
  const source=path.join(root,'source.txt'); await writeFile(source,'cli-data');
  const common=['--root',root,'--disk','local','--compact'];
  const put=JSON.parse(await command(['put',source,'docs/a.txt',...common],root));
  const stat=JSON.parse(await command(['stat','docs/a.txt',...common],root));
  const list=JSON.parse(await command(['list','docs','--limit','10',...common],root));
  const cat=await command(['cat','docs/a.txt','--root',root,'--disk','local'],root);
  const copy=JSON.parse(await command(['copy','docs/a.txt','docs/b.txt',...common],root));
  const movePlan=JSON.parse(await command(['move','docs/b.txt','docs/c.txt',...common],root));
  const removePlan=JSON.parse(await command(['remove','docs/a.txt',...common],root));
  const verify=JSON.parse(await command(['verify','docs/a.txt','--sha256',put.result.hashes.sha256,...common],root));
  const capabilities=JSON.parse(await command(['capabilities','local',...common],root));
  const doctor=JSON.parse(await command(['doctor','--json',...common],root));
  assert.equal(put.ok,true); assert.equal(stat.ok,true); assert.equal(list.ok,true); assert.equal(cat,'cli-data'); assert.equal(copy.ok,true);
  assert.equal(movePlan.dryRun,true); assert.equal(removePlan.dryRun,true); assert.equal(verify.result.ok,true); assert.equal(capabilities.ok,true); assert.equal(doctor.ok,true);
  return {ok:true,commands:['list','stat','cat','put','copy','move','remove','verify','capabilities','doctor'],options:['--root','--disk','--config','--timeout','--json','--compact','--apply','--verbose'],destructiveDryRun:{move:movePlan,remove:removePlan}};
 });
}
await runMain(import.meta.url,run);
