'use strict';
export class UdpReliabilityInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'reliability',value:value.validation?.analyses?.reliability||null});} }
export default UdpReliabilityInspector;
