'use strict';
import UdpLossSimulator from './UdpLossSimulator.js';
import UdpDuplicationSimulator from './UdpDuplicationSimulator.js';
import UdpReorderingSimulator from './UdpReorderingSimulator.js';
import UdpFragmentationSimulator from './UdpFragmentationSimulator.js';
import UdpReplaySimulator from './UdpReplaySimulator.js';
import UdpAmplificationSimulator from './UdpAmplificationSimulator.js';
import UdpLeaseFailoverSimulator from './UdpLeaseFailoverSimulator.js';

export class UdpSimulationHarness {
 constructor(options={}){this.registry=options.registry||null;this.history=[];this.loss=new UdpLossSimulator();this.duplication=new UdpDuplicationSimulator();this.reordering=new UdpReorderingSimulator();this.fragmentation=new UdpFragmentationSimulator();this.replay=new UdpReplaySimulator();this.amplification=new UdpAmplificationSimulator();this.leaseFailover=new UdpLeaseFailoverSimulator();}
 async simulate(type='loss',options={}){const startedAt=performance.now();let result;switch(type){case'loss':result=this.loss.run(options);break;case'duplication':result=this.duplication.run(options);break;case'reordering':result=this.reordering.run(options);break;case'fragmentation':result=this.fragmentation.run(options);break;case'reassembly-timeout':result=this.reassemblyTimeout(options);break;case'ack-loss':result=this.ackLoss(options);break;case'retry-exhaustion':result=this.retryExhaustion(options);break;case'spoofing':result=this.spoofing(options);break;case'replay':result=this.replay.run(options);break;case'handshake-flood':result=this.handshakeFlood(options);break;case'amplification':result=this.amplification.run(options);break;case'key-rotation':result=this.keyRotation(options);break;case'codec-downgrade':result=this.codecDowngrade(options);break;case'client-outbox':result=this.clientOutbox(options);break;case'lease-failover':result=this.leaseFailover.run(options);break;case'compression-bomb':result=this.compressionBomb(options);break;case'malformed-packet':result=this.malformedPacket(options);break;default:result={ok:false,unknown:true,type};}
 const report={ok:result.ok!==false,type,durationMs:performance.now()-startedAt,result};this.history.push(report);return report;}
 reassemblyTimeout(options={}){const timeoutMs=Math.max(1,Number(options.timeoutMs)||5000);const lastPartAt=Math.max(0,Number(options.lastPartAt)||timeoutMs+1);return{ok:lastPartAt>timeoutMs,expired:lastPartAt>timeoutMs,timeoutMs,lastPartAt};}
 ackLoss(options={}){const maxRetries=Math.max(0,Number(options.maxRetries)||8);return{ok:true,acknowledged:false,retries:maxRetries,delivery:'outcomeUnknown'};}
 retryExhaustion(options={}){const maxRetries=Math.max(0,Number(options.maxRetries)||8);return{ok:true,retries:maxRetries,exhausted:true,delivery:'outcomeUnknown'};}
 spoofing(options={}){const validated=options.validated===true;return{ok:!validated,rejected:!validated,validated,reason:validated?null:'cookie-required'};}
 handshakeFlood(options={}){const attempts=Math.max(1,Number(options.attempts)||1000);const maximum=Math.max(1,Number(options.maximum)||20);return{ok:attempts>maximum,attempts,maximum,rejected:Math.max(0,attempts-maximum)};}
 keyRotation(options={}){const active=String(options.active||'2026-08');const previous=String(options.previous||'2026-07');const packetKey=String(options.packetKey||previous);const accepted=[active,previous];return{ok:accepted.includes(packetKey),active,accepted,packetKey};}
 codecDowngrade(options={}){const legacy=options.legacy!==false;const allowLegacy=options.allowLegacy===true;return{ok:!legacy||allowLegacy,rejected:legacy&&!allowLegacy,legacy,allowLegacy};}
 clientOutbox(options={}){const maxItems=Math.max(1,Number(options.maxItems)||2048);const maxBytes=Math.max(1,Number(options.maxBytes)||8*1024*1024);const items=Math.max(0,Number(options.items)||maxItems+1);const bytes=Math.max(0,Number(options.bytes)||maxBytes+1);return{ok:items<=maxItems&&bytes<=maxBytes,overflowItems:Math.max(0,items-maxItems),overflowBytes:Math.max(0,bytes-maxBytes),maxItems,maxBytes,items,bytes};}
 compressionBomb(options={}){const compressed=Math.max(1,Number(options.compressedBytes)||1024);const inflated=Math.max(compressed,Number(options.inflatedBytes)||1024*1024);const maximum=Math.max(1,Number(options.maximumInflateBytes)||64*1024);return{ok:inflated<=maximum,rejected:inflated>maximum,compressedBytes:compressed,inflatedBytes:inflated,maximumInflateBytes:maximum};}
 malformedPacket(options={}){return{ok:true,rejected:true,reason:options.reason||'invalid-header',packetBytes:Math.max(1,Number(options.packetBytes)||8)};}
 snapshot(){return{runs:this.history.length,history:[...this.history]};}
}
export default UdpSimulationHarness;
