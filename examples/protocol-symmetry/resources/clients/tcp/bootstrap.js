'use strict';

import { RpcClient } from '#tcp';
import { withTcpRoutes } from '#tcp-client-routing';
import routes from './routes.js';
import manifest from '../../../generated/tcp-routes.js';

const client = withTcpRoutes(new RpcClient('127.0.0.1', 3000, {
  reconnect: { enabled: true, attempts: 10 },
  offlineQueue: true,
  ackTimeoutMs: 5_000,
}));

client.useRoutes(routes, { manifest, strictManifest: true });
await client.connectAsync();

const device = await client.route('tcp.v1.devices.show', { deviceId: 'sensor-17' }).request();
const telemetry = await client.route('tcp.device.telemetry').request({ temperature: 22.4, humidity: 41 });

console.log({ device, telemetry, routeHealth: client.routeHealth() });
