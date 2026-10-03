'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpSlowClientSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('slow-client',options);} }
export default HttpSlowClientSimulator;
