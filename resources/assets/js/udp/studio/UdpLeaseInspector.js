'use strict';
export class UdpLeaseInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'lease',value:value.runtime?.lease||value.runtime?.servers||null});} }
export default UdpLeaseInspector;
