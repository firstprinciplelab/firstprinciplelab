'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpStreamBackpressureSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('stream-backpressure',options);} }
export default HttpStreamBackpressureSimulator;
