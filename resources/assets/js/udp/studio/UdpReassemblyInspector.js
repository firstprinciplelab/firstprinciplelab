'use strict';
export class UdpReassemblyInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'reassembly',fragmentation:value.validation?.analyses?.fragmentation||null,reassembly:value.validation?.analyses?.reassembly||null});} }
export default UdpReassemblyInspector;
