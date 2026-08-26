'use strict';
const { RemoteValidationController, ValidationTransportBridge } = require('../../src/integrations');

function createValidationTransports(studio, events) {
  const controller = new RemoteValidationController({ studio });
  const bridge = new ValidationTransportBridge({ controller, events });
  return {
    http: bridge.http(),
    websocket: bridge.websocket(),
    live: bridge.live(),
    tcp: bridge.tcp(),
    udp: bridge.udp(),
  };
}

module.exports = { createValidationTransports };
