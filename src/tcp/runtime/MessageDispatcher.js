'use strict';

import { tcpAsyncContext } from './AsyncContext.js';
import { MiddlewarePipeline } from './MiddlewarePipeline.js';
import { RequestScope } from './RequestScope.js';

export class MessageDispatcher {
  constructor(options = {}) { this.container = options.container || null; this.pipeline = options.pipeline || new MiddlewarePipeline({ container: this.container }); }
  async dispatch(options = {}) {
    const connectionScope = options.connectionScope || new RequestScope(this.container, { connection: options.connection });
    const scope = connectionScope.child({ message: options.message, payload: options.payload, signal: options.signal, ack: options.ack });
    const context = { ...options, container: scope, scope };
    try { return await tcpAsyncContext.run({ connection: options.connection, message: options.message, scope }, () => this.pipeline.run(options.middleware || [], context, () => resolveHandler(options.handler, scope, context))); }
    finally { await scope.close(); }
  }
}
async function resolveHandler(handler, scope, context) {
  let target = handler;
  if (typeof target === 'string') target = scope.resolve(target);
  if (typeof target === 'function' && target.prototype?.handle) target = scope.resolve(target) || new target();
  if (typeof target?.handle === 'function') return target.handle(context);
  if (typeof target === 'function') return target(context);
  throw new TypeError('TCP message handler is not callable');
}
export default MessageDispatcher;
