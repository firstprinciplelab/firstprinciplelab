'use strict';

/** Small application-test recorder that never exposes raw session IDs. */
export class SessionRecorder {
  constructor(options = {}) { this.entries = []; this.maxEntries = Math.max(1, Number(options.maxEntries) || 1_000); }
  capture(req, label = 'session') {
    const session = req?.session;
    const entry = {
      at: Date.now(),
      label: String(label),
      id: session?.manager?.fingerprint?.(session.id) || null,
      version: session?.version ?? null,
      dirty: session?.isDirty?.() || false,
      data: session?.snapshot?.() || null,
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) this.entries.splice(0, this.entries.length - this.maxEntries);
    return entry;
  }
  all() { return this.entries.map((entry) => structuredCloneSafe(entry)); }
  last() { return this.entries.length ? structuredCloneSafe(this.entries.at(-1)) : null; }
  clear() { this.entries.length = 0; return this; }
}
function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); } }
export default SessionRecorder;
