'use strict';

import { RawNodeClient } from '#udp';
import { withUdpRoutes } from '#udp-client-routing';
import routes from './routes.js';
import manifest from '../../../generated/udp-routes.js';

const client = withUdpRoutes(new RawNodeClient({ timeout: 5_000, reconnect: true, maxRetries: 10 }));
client.useRoutes(routes, { manifest, strictManifest: true });
client.connect('127.0.0.1', 3000);

const pong = await client.route('udp.ping').request({ clientAt: Date.now() });
const accepted = await client.route('udp.device.telemetry.ingest', { deviceId: 'sensor-17' }).request({ temperature: 22.4 });
await client.route('udp.device.beacon', { deviceId: 'sensor-17' }).send({ battery: 91 });

console.log({ pong, accepted, routeHealth: client.routeHealth() });
