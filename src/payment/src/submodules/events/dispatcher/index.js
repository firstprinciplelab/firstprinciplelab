'use strict';

class EventDispatcher {
  constructor(options = {}) { this.handlers = new Map(); this.errorPolicy = options.errorPolicy || 'isolate'; this.logger = options.logger || console; }
  register(eventType, handler) { if (typeof handler !== 'function') throw new TypeError('Event handler must be a function.'); const list = this.handlers.get(eventType) || []; list.push(handler); this.handlers.set(eventType, list); return () => { const index = list.indexOf(handler); if (index >= 0) list.splice(index, 1); }; }
  on(eventType, handler) { return this.register(eventType, handler); }
  async dispatch(event) { const type = event?.type; const handlers = [...(this.handlers.get(type) || []), ...(this.handlers.get('*') || [])]; const errors = []; for (const handler of handlers) { try { await handler(event); } catch (error) { errors.push(error); this.logger.error?.(`[payment:event] handler failed for ${type}`, { code: error?.code, message: error?.message }); } } if (errors.length && this.errorPolicy === 'propagate') throw errors[0]; return { handlers: handlers.length, errors }; }
}
module.exports = EventDispatcher;
