'use strict';

import { definePostRoutes } from './routes.js';

export async function register({ runtime, store } = {}) {
  runtime?.provide?.('feature.post', Object.freeze({ store }));
  return definePostRoutes;
}

export default Object.freeze({ name: 'post', register });
