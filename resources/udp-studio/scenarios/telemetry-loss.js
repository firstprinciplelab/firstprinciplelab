'use strict';
import { UdpScenarioDefinition } from '#udp/studio/index.js';
export default class TelemetryLossScenario extends UdpScenarioDefinition { static id='telemetry.loss'; static subject='telemetry.ingest'; static simulation='loss'; static state=Object.freeze({packets:1000,lossRate:0.1}); static expected=Object.freeze({ok:true}); }
