'use strict';

import { defineClientProtocolRoutes } from '../core/defineClientProtocolRoutes.js';

export function defineClientUdpRoutes(builder, options = {}) {
  return defineClientProtocolRoutes(builder, { ...options, protocol: 'udp' });
}

export default defineClientUdpRoutes;
