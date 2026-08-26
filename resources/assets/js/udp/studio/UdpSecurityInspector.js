'use strict';
export class UdpSecurityInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.doctor();return Object.freeze({area:'security',security:value.validation?.analyses?.security||null,amplification:value.validation?.analyses?.amplification||null});} }
export default UdpSecurityInspector;
