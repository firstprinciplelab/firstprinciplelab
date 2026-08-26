'use strict';

import { UdpIntegrationDefinition } from '#udp/studio/index.js';

export default class EventsIntegration extends UdpIntegrationDefinition {
  static id = 'events';
  static bindings = Object.freeze(['events']);
  static optional = true;
}
