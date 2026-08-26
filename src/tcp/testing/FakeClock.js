'use strict';

export class FakeClock {
  constructor(now = 0) { this.now = Number(now) || 0; this.sequence = 0; this.tasks = new Map(); }
  setTimeout(callback, delay = 0) { const id = ++this.sequence; this.tasks.set(id, { id, at: this.now + Math.max(0, delay), callback, interval: 0 }); return id; }
  setInterval(callback, delay = 0) { const id = ++this.sequence; const interval = Math.max(1, delay); this.tasks.set(id, { id, at: this.now + interval, callback, interval }); return id; }
  clearTimeout(id) { this.tasks.delete(id); }
  clearInterval(id) { this.tasks.delete(id); }
  async tick(ms = 0) {
    const end = this.now + Math.max(0, ms);
    while (true) {
      const next = Array.from(this.tasks.values()).filter((task) => task.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      this.now = next.at;
      if (next.interval) next.at += next.interval; else this.tasks.delete(next.id);
      await next.callback();
    }
    this.now = end;
  }
  pending() { return this.tasks.size; }
}
export default FakeClock;
