'use strict';
import { UdpStoryDefinition } from '#udp/studio/index.js';
export default class TelemetryStory extends UdpStoryDefinition { static id='telemetry.ingest:default'; static subject='telemetry.ingest'; static state=Object.freeze({operationId:'op-1',deviceId:'device-1',readings:{temperature:21.5}}); static expected=Object.freeze({ok:true}); }
