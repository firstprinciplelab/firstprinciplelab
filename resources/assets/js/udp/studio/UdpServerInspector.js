'use strict';
export class UdpServerInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'servers',value:value.runtime||null,runtimeCreated:value.runtimeCreated===true});} }
export default UdpServerInspector;
