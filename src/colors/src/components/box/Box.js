'use strict';

import { maxLineWidth, visibleLength, truncate, padEndVisible, wrap } from '../../core/unicode/TerminalWidth.js';

const PRESETS = Object.freeze({
  unicode: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' },
  rounded: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║' },
  ascii: { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|' },
});

export class Box {
  constructor(runtime, value, options = {}) {
    this.runtime = runtime;
    this.value = String(value ?? '');
    this.options = {
      border: options.border || 'rounded',
      paddingX: Math.max(0, Number(options.paddingX ?? options.padding ?? 1) | 0),
      paddingY: Math.max(0, Number(options.paddingY ?? 0) | 0),
      width: Math.max(0, Number(options.width ?? 0) | 0),
      title: String(options.title ?? ''),
      borderStyle: options.borderStyle || 'dim',
      titleStyle: options.titleStyle || ['bold', 'cyan'],
    };
  }

  render() {
    const chars = PRESETS[this.options.border] || PRESETS.rounded;
    const contentWidth = this.options.width > 0 ? Math.max(1, this.options.width - this.options.paddingX * 2 - 2) : Math.max(1, maxLineWidth(this.value));
    const lines = this.value.split(/\r?\n/).flatMap((line) => wrap(line, contentWidth));
    const borderStyle = this.runtime?.resolveStyle?.(this.options.borderStyle);
    const titleStyle = this.runtime?.resolveStyle?.(this.options.titleStyle);
    const sb = (s) => typeof borderStyle === 'function' ? borderStyle(s) : s;
    const st = (s) => typeof titleStyle === 'function' ? titleStyle(s) : s;
    const innerWidth = contentWidth + this.options.paddingX * 2;
    let topBody = chars.h.repeat(innerWidth);
    if (this.options.title) {
      const title = truncate(` ${this.options.title} `, innerWidth);
      const rawWidth = visibleLength(title);
      topBody = title + chars.h.repeat(Math.max(0, innerWidth - rawWidth));
      topBody = st(title) + sb(chars.h.repeat(Math.max(0, innerWidth - rawWidth)));
    } else topBody = sb(topBody);
    const output = [sb(chars.tl) + topBody + sb(chars.tr)];
    for (let i = 0; i < this.options.paddingY; i++) output.push(sb(chars.v) + ' '.repeat(innerWidth) + sb(chars.v));
    for (const line of lines) output.push(sb(chars.v) + ' '.repeat(this.options.paddingX) + padEndVisible(line, contentWidth) + ' '.repeat(this.options.paddingX) + sb(chars.v));
    for (let i = 0; i < this.options.paddingY; i++) output.push(sb(chars.v) + ' '.repeat(innerWidth) + sb(chars.v));
    output.push(sb(chars.bl) + sb(chars.h.repeat(innerWidth)) + sb(chars.br));
    return output.join('\n');
  }

  toString() { return this.render(); }
}

export default Box;
