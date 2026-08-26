'use strict';

import { ClientUdpRouter } from '#routes/client/udp/index.js';

export function createTelemetryClientRouter({ client, manifest, app = null, container = null } = {}) {
  if (!client) throw new TypeError('Telemetry client router requires a UDP client.');
  return new ClientUdpRouter({
    client,
    manifest,
    app,
    container,
    strictManifest: true,
    middlewareTimeoutMs: 5_000,
  });
}

export default createTelemetryClientRouter;
