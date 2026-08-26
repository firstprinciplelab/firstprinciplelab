'use strict';
import { AsyncLocalStorage } from 'node:async_hooks';

export class TcpAsyncContext {
  constructor() { this.storage = new AsyncLocalStorage(); }
  run(context, fn, ...args) { return this.storage.run(context, fn, ...args); }
  enter(context) { return this.storage.enterWith(context); }
  get() { return this.storage.getStore() || null; }
  connection() { return this.get()?.connection || null; }
  message() { return this.get()?.message || null; }
}
export const tcpAsyncContext = new TcpAsyncContext();
export default tcpAsyncContext;
