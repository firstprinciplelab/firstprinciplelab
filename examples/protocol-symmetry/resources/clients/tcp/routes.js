'use strict';

import { defineClientTcpRoutes } from '#tcp-client-routing';
import ConnectionController from '../controllers/ConnectionController.js';
import DeviceController from '../controllers/DeviceController.js';
import SafeInboundPayload from '../middleware/SafeInboundPayload.js';

export default defineClientTcpRoutes((Tcp) => {
  Tcp.use(SafeInboundPayload);

  Tcp.connection([ConnectionController, 'connected'])
    .name('tcp.device.connected');

  Tcp.event('device:config:updated', [DeviceController, 'configUpdated'])
    .name('tcp.device.config.updated')
    .maxPayload('32kb');

  Tcp.event('device:command', [DeviceController, 'command'])
    .name('tcp.device.command')
    .maxPayload('16kb');

  Tcp.error([ConnectionController, 'error'])
    .name('tcp.device.error');

  Tcp.disconnect([ConnectionController, 'disconnected'])
    .name('tcp.device.disconnected');
}, { name: 'rawnode-device-tcp-client' });
