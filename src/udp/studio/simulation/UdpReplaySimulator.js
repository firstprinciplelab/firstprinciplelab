'use strict';
export class UdpReplaySimulator { run(options={}){const window=Math.max(1,Number(options.window)||64);const sequence=Math.max(0,Number(options.sequence)||1);const highest=Math.max(sequence,Number(options.highest)||100);const replay=sequence<=highest&&highest-sequence<window;return{ok:true,replay,accepted:options.policy==='allow'||!replay,rejected:replay&&options.policy!=='allow',window,sequence,highest};} }
export default UdpReplaySimulator;
