'use strict';
export class UdpContractTestHarness { constructor(options={}){this.parity=options.parity;this.compatibility=options.compatibility;} parityTest(server,client){return this.parity.compare(server,client);} compatibilityTest(previous,current){return this.compatibility.compare(previous,current);} assert(result,message='UDP contract assertion failed.'){if(!result?.ok&&!result?.compatible){const error=new Error(message);error.result=result;throw error;}return result;} }
export default UdpContractTestHarness;
