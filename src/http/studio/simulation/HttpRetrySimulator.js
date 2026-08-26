'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpRetrySimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('retry',options);} }
export default HttpRetrySimulator;
