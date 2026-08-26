"use strict";
import { TcpDurabilityDefinition } from "#tcp/studio/index.js";
export default class DurableTelemetryChannel extends TcpDurabilityDefinition {
    static id = "telemetry.durable";
    static stream = "rawnode:tcp:telemetry";
    static deadLetterStream = "rawnode:tcp:telemetry:dead";
    static group = "rawnode-tcp-telemetry";
    static maxLength = 100000;
    static batchSize = 100;
    static maxAttempts = 5;
}
