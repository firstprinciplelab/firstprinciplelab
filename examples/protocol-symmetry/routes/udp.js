'use strict';

import Udp from '#routes-udp';
import TelemetryController from '../app/Udp/Controllers/TelemetryController.js';

Udp.route('ping', [TelemetryController, 'ping'])
  .name('udp.ping')
  .reliability('unreliable')
  .response('required')
  .correlation('required')
  .maxPayload('1kb')
  .maxResponse('1kb');

Udp.group({ prefix: 'device', name: 'udp.device.' }, () => {
  Udp.route(':deviceId.telemetry', [TelemetryController, 'ingest'])
    .name('telemetry.ingest')
    .reliability('reliable')
    .response('required')
    .correlation('required')
    .idempotent(true, { ttlMs: 60_000 })
    .replay('transport')
    .maxPayload('64kb')
    .maxResponse('8kb')
    .concurrency(256);

  Udp.route(':deviceId.beacon', [TelemetryController, 'beacon'])
    .name('beacon')
    .reliability('unreliable')
    .response('none')
    .maxPayload('4kb')
    .concurrency(512);
});

Udp.outbound('device.:deviceId.command')
  .name('udp.device.command')
  .reliability('reliable')
  .correlation('preserve')
  .maxPayload('16kb');

export default Udp;
