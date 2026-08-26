'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpCorsPreflightSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('cors-preflight',options);} }
export default HttpCorsPreflightSimulator;
