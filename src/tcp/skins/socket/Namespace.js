'use strict';
import { EventEmitter } from 'node:events';
import BroadcastOperator from './BroadcastOperator.js';

export class Namespace extends EventEmitter {
  constructor(io, name) { super(); this.io = io; this.name = normalize(name); this.middleware = []; }
  event(name) { return this.name === '/' ? String(name) : `${this.name}:${name}`; }
  use(fn) { this.middleware.push(fn); return this; }
  handle(event, handler, options = {}) { this.io.handle(this.event(event), handler, { ...options, middleware: [...this.middleware, ...(options.middleware || [])] }); return this; }
  onEvent(event, handler, options = {}) { return this.handle(event, handler, options); }
  emit(event, data) { if (event === 'newListener' || event === 'removeListener' || event === 'error') return super.emit(event, data); return this.io.broadcast(this.event(event), data); }
  to(room) { return new BroadcastOperator(this.io).to(this.room(room)); }
  room(room) { return this.name === '/' ? String(room) : `${this.name}:${room}`; }
}
function normalize(name) { const value = String(name || '/').trim(); return value === '/' ? '/' : value.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9_.-]/g, '_'); }
export default Namespace;
