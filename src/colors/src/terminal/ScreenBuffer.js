'use strict';

import {
  visibleLength,
  sliceVisible,
  truncate,
  padEndVisible,
} from '../core/unicode/TerminalWidth.js';

export class ScreenBuffer {
  constructor(width = 80, height = 24, fill = ' ') {
    this.width = Math.max(1, Number(width) | 0);
    this.height = Math.max(1, Number(height) | 0);
    this.fill = String(fill || ' ')[0] || ' ';
    this.lines = Array.from({ length: this.height }, () => this.fill.repeat(this.width));
  }

  resize(width, height = this.height) {
    const nextWidth = Math.max(1, Number(width) | 0);
    const nextHeight = Math.max(1, Number(height) | 0);
    const old = this.lines.slice();
    this.width = nextWidth;
    this.height = nextHeight;
    this.lines = Array.from({ length: nextHeight }, (_, index) => {
      const line = old[index] || '';
      return padEndVisible(truncate(line, nextWidth, { preserveAnsi: true }), nextWidth, this.fill);
    });
    return this;
  }

  clear(fill = this.fill) {
    this.fill = String(fill || ' ')[0] || ' ';
    this.lines = Array.from({ length: this.height }, () => this.fill.repeat(this.width));
    return this;
  }

  write(row, column, value) {
    const y = Number(row) | 0;
    const x = Number(column) | 0;
    if (y < 0 || y >= this.height || x >= this.width) return this;

    const start = Math.max(0, x);
    const sourceOffset = x < 0 ? -x : 0;
    const room = this.width - start;
    const source = String(value ?? '');
    const chunk = sliceVisible(source, sourceOffset, sourceOffset + room, { preserveNonSgr: true });
    const chunkWidth = visibleLength(chunk);
    const current = this.lines[y] || '';
    const before = padEndVisible(sliceVisible(current, 0, start), start, this.fill);
    const afterStart = Math.min(this.width, start + chunkWidth);
    const after = sliceVisible(current, afterStart, this.width, { preserveNonSgr: true });
    this.lines[y] = padEndVisible(
      truncate(before + chunk + after, this.width, { preserveAnsi: true, ellipsis: '' }),
      this.width,
      this.fill,
    );
    return this;
  }

  drawBox(row, column, width, height, options = {}) {
    const chars = { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│', ...(options.chars || {}) };
    const w = Math.max(2, Number(width) | 0);
    const h = Math.max(2, Number(height) | 0);
    this.write(row, column, chars.tl + chars.h.repeat(w - 2) + chars.tr);
    for (let index = 1; index < h - 1; index++) {
      this.write(Number(row) + index, column, chars.v + ' '.repeat(w - 2) + chars.v);
    }
    this.write(Number(row) + h - 1, column, chars.bl + chars.h.repeat(w - 2) + chars.br);
    return this;
  }

  toString() { return this.lines.join('\n'); }
  snapshot() { return this.lines.slice(); }
}

export default ScreenBuffer;
