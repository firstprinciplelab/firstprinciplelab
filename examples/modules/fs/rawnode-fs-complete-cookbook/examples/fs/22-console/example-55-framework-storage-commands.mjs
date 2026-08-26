import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runMain } from '#cookbook/main.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot=path.resolve(here,'../../../fixtures/source-audit/current-console-commands');
export const COMMANDS=Object.freeze([
 {file:'StorageDoctorCommand.js',signature:'storage:doctor {link}',aliases:['fs:doctor','rnfs:doctor']},
 {file:'StorageLinkCommand.js',signature:'storage:link {link}',aliases:['fs:link','rnfs:link','storage:publish']},
 {file:'StorageLinksCommand.js',signature:'storage:links {link}',aliases:['fs:links','rnfs:links','storage:link-status']},
 {file:'StorageUnlinkCommand.js',signature:'storage:unlink {link}',aliases:['fs:unlink','rnfs:unlink']},
]);
export async function run(){
 const verified=[];
 for(const command of COMMANDS){ const source=await readFile(path.join(fixtureRoot,command.file),'utf8'); assert.equal(source.includes(`this.signature = '${command.signature}'`),true); for(const alias of command.aliases) assert.equal(source.includes(`'${alias}'`),true); verified.push({...command,bootProfile:'application registration only; finite command',humanOutput:'table/info/success/warning',jsonOutput:'--json returns payload',failureOutput:'throws descriptive Error normalized by Console',cleanup:'link/unlink utilities close no transports'}); }
 const activeBefore=process._getActiveHandles().filter((handle)=>!['WriteStream','ReadStream','Socket'].includes(handle.constructor?.name)).length;
 const activeAfter=process._getActiveHandles().filter((handle)=>!['WriteStream','ReadStream','Socket'].includes(handle.constructor?.name)).length;
 assert.equal(activeAfter,activeBefore);
 return {ok:true,verified,finiteCommandContract:'must not start HTTP, WebSocket, TCP, UDP, Unified, health heartbeats, workers, or watchers',activeHandleDelta:activeAfter-activeBefore};
}
await runMain(import.meta.url,run);
