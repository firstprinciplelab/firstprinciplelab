'use strict';

import { visibleLength, truncate, padEndVisible, wrap } from '../../core/unicode/TerminalWidth.js';

const BORDERS = Object.freeze({
  unicode: Object.freeze({ tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│', tm: '┬', bm: '┴', lm: '├', rm: '┤', mm: '┼' }),
  rounded: Object.freeze({ tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│', tm: '┬', bm: '┴', lm: '├', rm: '┤', mm: '┼' }),
  ascii: Object.freeze({ tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|', tm: '+', bm: '+', lm: '+', rm: '+', mm: '+' }),
  none: Object.freeze({ tl: '', tr: '', bl: '', br: '', h: '', v: ' ', tm: ' ', bm: ' ', lm: '', rm: '', mm: ' ' }),
});

function normalizeRows(rows) {
  if (!Array.isArray(rows)) return [];
  if (rows.length === 0) return [];
  if (rows.every((row) => row && typeof row === 'object' && !Array.isArray(row))) {
    const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
    return [headers, ...rows.map((row) => headers.map((key) => row[key]))];
  }
  return rows.map((row) => Array.isArray(row) ? row : [row]);
}

function alignCell(value, width, align) {
  const raw = String(value ?? '');
  const length = visibleLength(raw);
  if (length >= width) return truncate(raw, width);
  const space = width - length;
  if (align === 'right') return ' '.repeat(space) + raw;
  if (align === 'center') {
    const left = Math.floor(space / 2);
    return ' '.repeat(left) + raw + ' '.repeat(space - left);
  }
  return padEndVisible(raw, width);
}

export class Table {
  constructor(runtime, rows = [], options = {}) {
    this.runtime = runtime;
    this.rows = normalizeRows(rows);
    this.options = {
      border: options.border || 'unicode',
      padding: Math.max(0, Number(options.padding ?? 1) | 0),
      header: options.header !== false,
      maxWidth: Math.max(0, Number(options.maxWidth ?? 0) | 0),
      wrap: options.wrap !== false,
      align: options.align || [],
      headerStyle: options.headerStyle || ['bold'],
      borderStyle: options.borderStyle || 'dim',
      columnWidths: options.columnWidths || null,
    };
  }

  render() {
    if (!this.rows.length) return '';
    const columnCount = Math.max(...this.rows.map((row) => row.length));
    const rows = this.rows.map((row) => Array.from({ length: columnCount }, (_, i) => String(row[i] ?? '')));
    const widths = Array.from({ length: columnCount }, (_, col) => Math.max(1, ...rows.map((row) => Math.max(...row[col].split(/\r?\n/).map(visibleLength)))));

    if (Array.isArray(this.options.columnWidths)) {
      for (let i = 0; i < widths.length; i++) if (Number.isFinite(Number(this.options.columnWidths[i]))) widths[i] = Math.max(1, Number(this.options.columnWidths[i]) | 0);
    }

    if (this.options.maxWidth > 0) {
      const fixed = (columnCount + 1) + columnCount * this.options.padding * 2;
      let content = widths.reduce((a, b) => a + b, 0);
      while (content + fixed > this.options.maxWidth) {
        const index = widths.indexOf(Math.max(...widths));
        if (widths[index] <= 4) break;
        widths[index] -= 1;
        content -= 1;
      }
    }

    const border = BORDERS[this.options.border] || BORDERS.unicode;
    const borderStyle = this.runtime?.resolveStyle?.(this.options.borderStyle);
    const styleBorder = (s) => typeof borderStyle === 'function' ? borderStyle(s) : s;
    const line = (left, middle, right) => styleBorder(left + widths.map((w) => border.h.repeat(w + this.options.padding * 2)).join(middle) + right);
    const output = [line(border.tl, border.tm, border.tr)];

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
      const cellLines = rows[rowIndex].map((cell, col) => {
        const logical = cell.split(/\r?\n/).flatMap((part) => this.options.wrap ? wrap(part, widths[col]) : [truncate(part, widths[col])]);
        return logical.length ? logical : [''];
      });
      const height = Math.max(...cellLines.map((lines) => lines.length));
      for (let lineIndex = 0; lineIndex < height; lineIndex++) {
        const cells = cellLines.map((lines, col) => {
          let value = alignCell(lines[lineIndex] ?? '', widths[col], this.options.align[col] || 'left');
          if (rowIndex === 0 && this.options.header) {
            const style = this.runtime?.resolveStyle?.(this.options.headerStyle);
            if (typeof style === 'function') value = style(value);
          }
          return ' '.repeat(this.options.padding) + value + ' '.repeat(this.options.padding);
        });
        output.push(styleBorder(border.v) + cells.join(styleBorder(border.v)) + styleBorder(border.v));
      }
      if (rowIndex === 0 && this.options.header && rows.length > 1) output.push(line(border.lm, border.mm, border.rm));
    }

    output.push(line(border.bl, border.bm, border.br));
    return output.join('\n');
  }

  toString() { return this.render(); }
}

export default Table;
