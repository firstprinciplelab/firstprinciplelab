'use strict';

export default class DeviceController {
  async show(request) {
    return {
      ok: true,
      deviceId: request.params?.deviceId || request.param?.('deviceId'),
      transport: 'tcp',
    };
  }

  async updateConfig(request, response) {
    const deviceId = request.params?.deviceId || request.param?.('deviceId');
    const config = request.body || request.payload || {};
    response?.socket?.emit?.('device:config:updated', { deviceId, config, updatedAt: Date.now() });
    return { ok: true, deviceId, config };
  }

  async telemetry(request) {
    return {
      ok: true,
      accepted: true,
      receivedAt: Date.now(),
      telemetry: request.payload || request.body,
    };
  }
}
