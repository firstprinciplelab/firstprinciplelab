'use strict';
export class UdpPeerInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'peers',value:value.runtime?.peers||value.runtime?.servers||null});} }
export default UdpPeerInspector;
