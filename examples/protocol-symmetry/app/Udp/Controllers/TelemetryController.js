'use strict';
export default class TelemetryController {
  async ping(request) { return { ok: true, pong: true, serverAt: Date.now(), received: request.payload }; }
  async ingest(request) { return { ok: true, accepted: true, deviceId: request.params?.deviceId, receivedAt: Date.now() }; }
  async beacon() { return undefined; }
}
