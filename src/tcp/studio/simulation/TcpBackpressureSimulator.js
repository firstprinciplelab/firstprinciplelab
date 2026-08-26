'use strict';
export class TcpBackpressureSimulator { constructor(harness){this.harness=harness;} run(options={}){return this.harness.simulate('backpressure',options);} }
export default TcpBackpressureSimulator;
