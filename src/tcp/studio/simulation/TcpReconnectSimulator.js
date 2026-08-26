'use strict';
export class TcpReconnectSimulator { constructor(harness){this.harness=harness;} run(options={}){return this.harness.simulate('reconnect',options);} }
export default TcpReconnectSimulator;
