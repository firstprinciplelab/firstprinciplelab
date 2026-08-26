'use strict';

// RawNode Session package/framework entrypoint.

import { createSessionMiddleware } from './src/session/middleware.js';

export default createSessionMiddleware;
export * from './src/session/index.js';
