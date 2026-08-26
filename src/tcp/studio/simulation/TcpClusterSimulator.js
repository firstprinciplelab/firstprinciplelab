'use strict';
export class TcpClusterSimulator { constructor(harness){this.harness=harness;} run(options={}){return this.harness.simulate('cluster',options);} }
export default TcpClusterSimulator;
