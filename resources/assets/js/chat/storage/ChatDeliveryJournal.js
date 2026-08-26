'use strict';

export default class ChatDeliveryJournal {
  constructor(options = {}) {
    this.key = String(options.key || 'rawnode.chat.enterprise.outbox.v1');
    this.maximumItems = Math.max(1, Number(options.maximumItems) || 256);
    this.maximumBytes = Math.max(64 * 1024, Number(options.maximumBytes) || 2 * 1024 * 1024);
    this.retentionMs = Math.max(60_000, Number(options.retentionMs) || 7 * 86_400_000);
  }
  read() {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.key) || '[]');
      const cutoff = Date.now() - this.retentionMs;
      return Array.isArray(parsed) ? parsed.filter((entry) => Number(entry?.updatedAt || entry?.createdAt || 0) >= cutoff).slice(-this.maximumItems) : [];
    } catch { return []; }
  }
  write(records) {
    let list = Array.from(records || []).slice(-this.maximumItems);
    while (list.length) {
      const encoded = JSON.stringify(list);
      if (new TextEncoder().encode(encoded).byteLength <= this.maximumBytes) {
        try { localStorage.setItem(this.key, encoded); return true; } catch { return false; }
      }
      list.shift();
    }
    try { localStorage.removeItem(this.key); } catch {}
    return true;
  }
  clear() { try { localStorage.removeItem(this.key); } catch {} }
}
