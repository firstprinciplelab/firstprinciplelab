'use strict';

import { defineClientProtocolRoutes } from '../core/defineClientProtocolRoutes.js';

export function defineClientTcpRoutes(builder, options = {}) {
  return defineClientProtocolRoutes(builder, { ...options, protocol: 'tcp' });
}

export default defineClientTcpRoutes;
