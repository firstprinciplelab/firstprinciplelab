'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpCacheStampedeSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('cache-stampede',options);} }
export default HttpCacheStampedeSimulator;
