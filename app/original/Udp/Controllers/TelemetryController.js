'use strict';
import Controller from './Controller.js';

export default class TelemetryController extends Controller {
  async ping(request) { return { pong: true, requestId: request.id, at: Date.now() }; }
  async ingest(request) {
    return { accepted: true, deviceId: request.params.deviceId, reliable: request.reliable };
  }
}
