"use strict";
import { TcpCommandDefinition } from "#tcp/studio/index.js";
export default class DeviceTelemetryIngestCommand extends TcpCommandDefinition {
    static id = "telemetry.ingest";
    static event = "telemetry:ingest";
    static acknowledgement = Object.freeze({ mode: "required", timeoutMs: 5000 });
    static maxPayloadBytes = 65536;
    static maxResponseBytes = 8192;
    static timeoutMs = 10000;
    static concurrency = 128;
    static middleware = Object.freeze(["tcp.authenticate-device", "tcp.resolve-tenant", "tcp.telemetry-rate-limit"]);
    static auth = "tcp-device";
    static ability = "telemetry.ingest";
    static codec = "bson";
    static idempotency = Object.freeze({ required: true, ttlMs: 86400000, key: "operationId" });
    static durability = Object.freeze({
        enabled: true,
        required: false,
        stream: "rawnode:tcp:telemetry",
        deadLetterStream: "rawnode:tcp:telemetry:dead",
        maxAttempts: 5,
    });
    static recovery = Object.freeze({ enabled: true, required: false, ttlMs: 60000, maximumOperations: 1024 });
    static backpressure = Object.freeze({
        strategy: "defer-to-durable-stream",
        maxBufferedBytes: 2097152,
        maxQueuedMessages: 2048,
        volatile: false,
    });
    static schema(payload) {
        if (!payload || typeof payload !== "object" || Array.isArray(payload))
            return { ok: false, message: "Telemetry payload must be an object." };
        if (!String(payload.operationId || "").trim()) return { ok: false, message: "operationId is required." };
        if (!String(payload.deviceId || "").trim()) return { ok: false, message: "deviceId is required." };
        return { ok: true };
    }
}
