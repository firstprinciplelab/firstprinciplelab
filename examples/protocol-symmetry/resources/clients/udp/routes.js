'use strict';

import { defineClientUdpRoutes } from '#udp-client-routing';
import ConnectionController from '../controllers/ConnectionController.js';
import DeviceController from '../controllers/DeviceController.js';
import SafeDatagramPayload from '../middleware/SafeDatagramPayload.js';

export default defineClientUdpRoutes((Udp) => {
  Udp.use(SafeDatagramPayload);

  Udp.connected([ConnectionController, 'connected']).name('udp.connected');
  Udp.validated([ConnectionController, 'validated']).name('udp.validated');

  Udp.message('device.:deviceId.command', [DeviceController, 'command'])
    .name('udp.device.command')
    .maxPayload('16kb');

  Udp.error([ConnectionController, 'error']).name('udp.error');
  Udp.disconnected([ConnectionController, 'disconnected']).name('udp.disconnected');
}, { name: 'rawnode-device-udp-client' });
