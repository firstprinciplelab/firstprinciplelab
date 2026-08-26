'use strict';
export class UdpFragmentationSimulator { run(options={}){const messageBytes=Math.max(1,Number(options.messageBytes)||256*1024);const chunkBytes=Math.max(1,Number(options.chunkBytes)||1024);const maxParts=Math.max(1,Number(options.maxParts)||256);const parts=Math.ceil(messageBytes/chunkBytes);return{ok:parts<=maxParts,messageBytes,chunkBytes,parts,maxParts,overflow:Math.max(0,parts-maxParts)};} }
export default UdpFragmentationSimulator;
