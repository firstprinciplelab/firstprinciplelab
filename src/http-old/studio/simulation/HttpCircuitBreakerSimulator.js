'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpCircuitBreakerSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('circuit-breaker',options);} }
export default HttpCircuitBreakerSimulator;
