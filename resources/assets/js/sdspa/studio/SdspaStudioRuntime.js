'use strict';
export class SdspaStudioRuntime {
  constructor(options = {}) { this.client = options.client || globalThis.RawNode?.sdspa || globalThis.rawnode?.sdspa || null; this.historyLimit = Math.max(10, Number(options.historyLimit || 200)); this.events = []; this.listeners = []; this.started = false; }
  start() { if (this.started || typeof document === 'undefined') return this; this.started = true; for (const name of ['sdspa:navigation:before','sdspa:navigation:started','sdspa:navigation:fetched','sdspa:navigation:validated','sdspa:assets:prepared','sdspa:page:leaving','sdspa:dom:committed','sdspa:page:activating','sdspa:navigation:ready','sdspa:navigation:cancelled','sdspa:navigation:error']) { const handler = (event) => { this.events.push({ name, at: Date.now(), detail: summarize(event.detail) }); if (this.events.length > this.historyLimit) this.events.splice(0, this.events.length - this.historyLimit); }; document.addEventListener(name, handler); this.listeners.push([name, handler]); } return this; }
  stop() { for (const [name, handler] of this.listeners) document.removeEventListener(name, handler); this.listeners = []; this.started = false; return this; }
  snapshot() { return Object.freeze({ started: this.started, client: this.client?.snapshot?.() || this.client?.status?.() || null, events: Object.freeze([...this.events]) }); }
}
function summarize(value) { if (!value || typeof value !== 'object') return value; return { id: value.navigation?.id || value.id || null, url: value.navigation?.metadata?.url || value.url || null, phase: value.phase || null, status: value.status || null, error: value.error ? { code: value.error.code || null, message: value.error.message || String(value.error) } : null }; }
export default SdspaStudioRuntime;
