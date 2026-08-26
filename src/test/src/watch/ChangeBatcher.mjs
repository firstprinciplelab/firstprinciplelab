'use strict';

export class ChangeBatcher {
  constructor(delayMs = 75) { this.delayMs = delayMs; this.files = new Set(); this.timer = null; this.resolve = null; }
  add(file) {
    this.files.add(file);
    clearTimeout(this.timer);
    if (!this.resolve) this.promise = new Promise((resolve) => { this.resolve = resolve; });
    this.timer = setTimeout(() => {
      const files = Array.from(this.files);
      this.files.clear();
      const resolve = this.resolve;
      this.resolve = null;
      this.timer = null;
      resolve(files);
    }, this.delayMs);
    this.timer.unref?.();
    return this.promise;
  }
  close() { clearTimeout(this.timer); this.resolve?.(Array.from(this.files)); this.resolve = null; this.files.clear(); }
}
