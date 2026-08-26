'use strict';

export default class ChatGapDetector {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.onGap = typeof options.onGap === 'function' ? options.onGap : null;
    this.lastByRoom = new Map();
    this.gaps = new Map();
  }

  seed(room, messages = []) {
    let maximum = 0;
    for (const message of messages) maximum = Math.max(maximum, Number(message?.sequence) || 0);
    if (maximum > 0) this.lastByRoom.set(String(room), maximum);
  }

  observe(message) {
    if (!this.enabled || !message?.room) return { gap: false };
    const sequence = Number(message.sequence);
    if (!Number.isSafeInteger(sequence) || sequence < 1) return { gap: false };
    const room = String(message.room);
    const previous = Number(this.lastByRoom.get(room) || 0);
    if (sequence <= previous) return { gap: false, duplicate: true, previous, sequence };
    const gap = previous > 0 && sequence > previous + 1;
    this.lastByRoom.set(room, sequence);
    if (gap) {
      const diagnostic = Object.freeze({ room, expected: previous + 1, actual: sequence, detectedAt: Date.now() });
      this.gaps.set(room, diagnostic);
      try { this.onGap?.(diagnostic); } catch {}
      return { gap: true, diagnostic };
    }
    return { gap: false, previous, sequence };
  }

  resolve(room, sequence = null) {
    this.gaps.delete(String(room));
    if (Number.isSafeInteger(Number(sequence))) this.lastByRoom.set(String(room), Number(sequence));
  }

  snapshot() {
    return Object.freeze({ enabled: this.enabled, rooms: Object.freeze(Object.fromEntries(this.lastByRoom)), gaps: Object.freeze([...this.gaps.values()]), at: Date.now() });
  }
}
