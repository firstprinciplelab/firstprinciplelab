'use strict';

export class FakeClock {
  constructor(now = 0) { this.now = Number(now) || 0; this._timers = []; this._id = 0; }
  setTimeout(fn, delay = 0) {
    const timer = { id: ++this._id, at: this.now + Math.max(0, Number(delay) || 0), fn, active: true };
    this._timers.push(timer);
    return timer.id;
  }
  clearTimeout(id) { const timer = this._timers.find((item) => item.id === id); if (timer) timer.active = false; }
  tick(ms) {
    this.now += Math.max(0, Number(ms) || 0);
    this._timers.sort((a, b) => a.at - b.at);
    for (const timer of this._timers) {
      if (timer.active && timer.at <= this.now) { timer.active = false; timer.fn(); }
    }
    this._timers = this._timers.filter((timer) => timer.active);
  }
}

export default FakeClock;
