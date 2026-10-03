'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpUploadSimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('upload',options);} }
export default HttpUploadSimulator;
