'use strict';

import UdpController from '../Base/UdpController.js';

export default class TelemetryController extends UdpController {
  async ingest(request) {
    request.signal?.throwIfAborted?.();
    const repository = this.resolve('telemetry.repository');
    if (typeof repository?.storeIdempotently !== 'function') {
      const error = new Error('Telemetry repository is unavailable.');
      error.code = 'TELEMETRY_REPOSITORY_UNAVAILABLE';
      throw error;
    }

    const operationId = String(request.payload.operationId);
    const record = Object.freeze({
      operationId,
      deviceId: String(request.payload.deviceId),
      tenantId: request.tenantId || null,
      readings: Object.freeze({ ...request.payload.readings }),
      recordedAt: request.payload.recordedAt || null,
      receivedAt: new Date().toISOString(),
      peer: Object.freeze({
        address: request.rinfo?.address || null,
        port: request.rinfo?.port || null,
        validated: request.validated === true,
      }),
    });

    const result = await repository.storeIdempotently(operationId, record, {
      signal: request.signal,
    });

    await this.dispatchDomainEvent('telemetry:received', {
      ...record,
      duplicate: result?.duplicate === true,
    }, request);

    return {
      ok: true,
      operationId,
      accepted: true,
      duplicate: result?.duplicate === true,
      receivedAt: record.receivedAt,
    };
  }
}
