'use strict';
export class UdpDurabilityInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'durability',value:value.validation?.analyses?.durability||null});} }
export default UdpDurabilityInspector;
