'use strict';

import { UdpApplicationDefinition } from '#udp/studio/index.js';
import TelemetryIngestCommand from '../Commands/TelemetryIngestCommand.js';
import TelemetryConfigurationChangedEvent from '../Events/TelemetryConfigurationChangedEvent.js';
import TelemetryController from '../Controllers/TelemetryController.js';

export default class TelemetryGatewayApplication extends UdpApplicationDefinition {
  static id = 'telemetry.gateway';
  static version = '1.0.0';
  static server = 'default';
  static definitions = Object.freeze([
    'command:telemetry.ingest',
    'event:telemetry.configuration.changed',
    'contract:telemetry.payload',
    'reliability:telemetry.reliability',
    'handshake:device.handshake',
    'encryption:device.encryption',
    'peer-group:device.fleet',
    'presence:device.presence',
  ]);
  static clients = Object.freeze(['telemetry.gateway.client']);
  static integrations = Object.freeze(['events']);
  static security = Object.freeze({
    validatedPeer: true,
    encryption: 'required',
  });

  static register(router) {
    TelemetryIngestCommand.registerServer(router, [TelemetryController, 'ingest']);
    TelemetryConfigurationChangedEvent.registerServer(router);
    return router;
  }
}
