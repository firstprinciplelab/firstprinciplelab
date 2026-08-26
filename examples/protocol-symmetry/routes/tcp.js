'use strict';

import Tcp from '#routes-tcp';
import DeviceController from '../app/Tcp/Controllers/DeviceController.js';

Tcp.group({ prefix: '/v1', name: 'tcp.v1.' }, () => {
  Tcp.get('/devices/:deviceId', [DeviceController, 'show'])
    .name('devices.show')
    .where('deviceId', /^[a-zA-Z0-9_-]{1,64}$/u)
    .timeout(5_000)
    .maxPayload('8kb');

  Tcp.post('/devices/:deviceId/config', [DeviceController, 'updateConfig'])
    .name('devices.config.update')
    .timeout(7_500)
    .maxPayload('64kb');
});

Tcp.event('device:telemetry', [DeviceController, 'telemetry'])
  .name('tcp.device.telemetry')
  .ack({ mode: 'required', timeoutMs: 5_000 })
  .maxPayload('64kb')
  .concurrency(128)
  .tags('tcp', 'device', 'telemetry');

Tcp.outbound('device:config:updated')
  .name('tcp.device.config.updated')
  .maxPayload('32kb');

Tcp.outbound('device:command')
  .name('tcp.device.command')
  .maxPayload('16kb');

export default Tcp;
