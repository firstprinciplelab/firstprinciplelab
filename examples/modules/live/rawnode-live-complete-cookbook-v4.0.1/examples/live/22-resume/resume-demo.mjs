'use strict'; import { LiveResumeRegistry } from '#live';
let now=1_000; const registry=new LiveResumeRegistry({secret:'resume-secret',maxEntries:10,ttlMs:5_000,clock:()=>now});
const connection={id:()=> 'connection-1',meta:{protocolVersion:3,capabilities:new Set(['resume'])},rooms:new Set(['public.chat'])};
const issued=registry.issue(connection,{identityHash:'user-hash',tenantId:'tenant-1',operationIds:['op-1'],lastClientSequence:4,lastServerSequence:7});
const resolved=registry.resolve(issued.token); now+=6_000; const expired=registry.resolve(issued.token);
process.stdout.write(`${JSON.stringify({issued:{token:'[redacted]',expiresAt:issued.expiresAt},resolved,expired},null,2)}
`); registry.close();
