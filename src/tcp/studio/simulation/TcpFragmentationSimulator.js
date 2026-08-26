'use strict';
export class TcpFragmentationSimulator { constructor(harness){this.harness=harness;} run(options={}){return this.harness.simulate('fragmentation',options);} }
export default TcpFragmentationSimulator;
