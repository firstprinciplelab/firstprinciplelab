// 'use strict';

// // routes/udp.js
// import Udp from '#routes-udp';
// import TelemetryController from '#udp-controllers/TelemetryController.js';

// Udp.route('ping', [TelemetryController, 'ping'])
//   .name('udp.ping')
//   .reliability('reliable')
//   .response('required');

// Udp.group({ prefix: 'device', name: 'udp.device.' }, () => {
//   Udp.route(':deviceId.telemetry', [TelemetryController, 'ingest'])
//     .name('telemetry.ingest')
//     .response('required')
//     .maxPayload('64kb');
// });
