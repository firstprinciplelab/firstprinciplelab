'use strict';

import { once } from 'node:events';
import { RoutedUdpClient } from '#routes/client/udp/index.js';
import createTelemetryClientRouter from '../routers/TelemetryClientRouter.js';
import registerTelemetryClientRoutes from '../routes/telemetry.js';

export function createTelemetryClientApplication({ host='127.0.0.1', port=3000, manifest, clientOptions={}, controller=null }={}) {
  if (!manifest) throw new TypeError('A verified UDP client manifest is required.');
  const client = new RoutedUdpClient({ ...clientOptions, autoConnect: false });
  const router = createTelemetryClientRouter({ client, manifest });
  registerTelemetryClientRoutes(router, { controller });
  const application = Object.freeze({
    client,
    router,
    async connect({ signal } = {}) {
      if (client.validated === true) return application;
      const validated = once(client, 'validated', { signal });
      client.connect(host, port);
      await validated;
      return application;
    },
    ingest(payload) {
      const operationId = String(payload?.operationId || '').trim();
      if (!operationId) throw new TypeError('operationId is required.');
      return router.route('telemetry.ingest').idempotencyKey(operationId).reliable().correlate(payload);
    },
    health() { return router.health(); },
    close() { router.close(); client.disconnect?.(); },
  });
  return application;
}

export default createTelemetryClientApplication;
