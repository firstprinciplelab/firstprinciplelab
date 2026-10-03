'use strict';
import HttpSimulationHarness from './HttpSimulationHarness.js';
export class HttpWebhookReplaySimulator { constructor(options={}){this.harness=options.harness||new HttpSimulationHarness();} async run(options={}){return this.harness.simulate('webhook-replay',options);} }
export default HttpWebhookReplaySimulator;
