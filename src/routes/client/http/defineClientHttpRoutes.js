'use strict';
import { defineClientProtocolRoutes } from '../core/defineClientProtocolRoutes.js';
export function defineClientHttpRoutes(builder, options = {}) {
  return defineClientProtocolRoutes(builder, { ...options, protocol: 'http' });
}
export default defineClientHttpRoutes;
