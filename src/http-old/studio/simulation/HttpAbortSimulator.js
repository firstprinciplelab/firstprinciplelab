'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpAbortSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('abort',options);} }
export default HttpAbortSimulator;
