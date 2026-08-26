"use strict";
import TcpController from "../Base/TcpController.js";
export default class TelemetryController extends TcpController {
    async ingest(request) {
        request.signal?.throwIfAborted?.();
        const record = Object.freeze({
            operationId: String(request.payload.operationId),
            deviceId: String(request.payload.deviceId),
            readings: Object.freeze({ ...request.payload.readings }),
            receivedAt: new Date().toISOString(),
        });
        const repository = this.resolve("telemetry.repository");
        const stored = await repository?.storeIdempotently?.(record.operationId, record, { signal: request.signal });
        await this.events?.dispatchAsync?.(
            "telemetry:received",
            { ...record, duplicate: stored?.duplicate === true },
            {
                signal: request.signal,
                context: {
                    correlationId: request.id,
                    source: { protocol: "tcp", route: request.route?.nameOrSignature || null },
                },
            }
        );
        return {
            ok: true,
            operationId: record.operationId,
            duplicate: stored?.duplicate === true,
            receivedAt: record.receivedAt,
        };
    }
}
