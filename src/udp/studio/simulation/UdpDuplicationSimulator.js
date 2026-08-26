'use strict';
export class UdpDuplicationSimulator { run(options={}){const packets=Math.max(1,Number(options.packets)||1000);const duplicateRate=Math.max(0,Math.min(1,Number(options.duplicateRate)??0.05));const duplicated=Math.round(packets*duplicateRate);return{ok:true,packets,duplicated,received:packets+duplicated,deduplicationRequired:duplicated>0};} }
export default UdpDuplicationSimulator;
