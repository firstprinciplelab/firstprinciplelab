'use strict';
export const UDP_STUDIO_PRESETS=Object.freeze([
{id:'telemetry-best-effort',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:false,durability:false},
{id:'telemetry-reliable',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'session-reliable',encryption:true,idempotency:true,durability:false},
{id:'device-gateway',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'durable-after-admission',encryption:true,idempotency:true,durability:true,recovery:true,presence:true},
{id:'secure-device-control',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'durable-after-admission',encryption:true,idempotency:true,durability:true,recovery:true},
{id:'agent-command',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'durable-after-admission',encryption:true,idempotency:true,durability:true,recovery:true},
{id:'service-discovery',kind:'query',reliability:'unreliable',response:'required',correlation:'required',replay:'allow',delivery:'best-effort',encryption:false},
{id:'health-beacon',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:false},
{id:'game-input',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:true},
{id:'game-state-snapshot',kind:'event',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:true},
{id:'native-collaboration',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'session-reliable',encryption:true,idempotency:true,recovery:true},
{id:'metrics-ingest',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:false},
{id:'presence',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:true,presence:true},
{id:'encrypted-datagram',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'reject',delivery:'best-effort',encryption:true},
{id:'durable-command',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'durable-after-admission',encryption:true,idempotency:true,durability:true,recovery:true},
{id:'redis-lease-owner',kind:'command',reliability:'reliable',response:'required',correlation:'required',replay:'reject',delivery:'session-reliable',encryption:true,cluster:'redis-lease'},
{id:'unified-udp',kind:'datagram',reliability:'unreliable',response:'none',correlation:'none',replay:'allow',delivery:'best-effort',encryption:false,unified:true},
]);
export function resolveUdpStudioPreset(id='telemetry-reliable'){const preset=UDP_STUDIO_PRESETS.find((entry)=>entry.id===id);if(!preset)throw new Error(`Unknown UDP Studio preset [${id}].`);return preset;}
export default UDP_STUDIO_PRESETS;
