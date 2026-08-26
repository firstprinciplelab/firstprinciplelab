'use strict';
import * as Live from '#live';
const required = [
  'LiveRuntime','LiveProtocolRouter','LiveConnection','LiveServiceProvider','LiveComponent','ComponentRegistry',
  'action','LiveActionDefinition','resolveLiveAction','LiveForm','form','LiveOperationLedger','LiveActionScheduler',
  'LiveResumeRegistry','LiveMetrics','LiveRoomPolicy','LiveStateStore','MemoryLiveStateStore','RedisLiveStateStore',
  'LiveCluster','LivePageRenderer','createLivePageRenderer','LIVE_PROTOCOL_VERSION','LIVE_DELIVERY_STATE','LIVE_PACKET',
];
const missing = required.filter((name) => !(name in Live));
if (missing.length) throw new Error(`Missing RawNode Live exports: ${missing.join(', ')}`);
process.stdout.write(`${JSON.stringify({ ok: true, exports: Object.keys(Live).sort() }, null, 2)}
`);
