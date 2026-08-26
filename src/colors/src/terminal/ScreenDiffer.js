'use strict';

const CSI = '\x1b[';

export class ScreenDiffer {
  constructor(options = {}) {
    this.previous = [];
    this.resetEachLine = options.resetEachLine !== false;
  }

  diff(nextLines, options = {}) {
    const next = Array.isArray(nextLines) ? nextLines.map(String) : String(nextLines ?? '').split('\n');
    const chunks = [];
    const max = Math.max(this.previous.length, next.length);
    const rowOffset = Math.max(0, Number(options.rowOffset || 0));

    for (let index = 0; index < max; index++) {
      const before = this.previous[index] || '';
      const after = next[index] || '';
      if (before === after) continue;
      const reset = this.resetEachLine && after ? `${CSI}0m` : '';
      chunks.push(`${CSI}${rowOffset + index + 1};1H${CSI}2K${after}${reset}`);
    }

    this.previous = next.slice();
    return chunks.join('');
  }

  reset() { this.previous = []; }
  snapshot() { return this.previous.slice(); }
}

export default ScreenDiffer;
