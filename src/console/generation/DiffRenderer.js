'use strict';

/** Bounded line-oriented diff for dry-run previews; intentionally zero-dependency. */
export class DiffRenderer {
  constructor(options = {}) {
    this.context = Math.max(0, Number(options.context) || 3);
    this.maxLines = Math.max(20, Number(options.maxLines) || 2_000);
  }

  render(before = '', after = '', options = {}) {
    const left = String(before).split('\n');
    const right = String(after).split('\n');
    if (before === after) return '';
    const edits = diffLines(left, right, this.maxLines);
    const name = options.path || 'generated-file';
    return [`--- a/${name}`, `+++ b/${name}`, ...edits].join('\n') + '\n';
  }
}

function diffLines(left, right, maxLines) {
  // Longest-common-subsequence is bounded to avoid quadratic memory on huge files.
  if (left.length * right.length > 2_000_000) {
    return [
      `@@ replaced ${left.length} line(s) with ${right.length} line(s) @@`,
      ...right.slice(0, maxLines).map((line) => `+${line}`),
      ...(right.length > maxLines ? ['+…[diff truncated]'] : []),
    ];
  }
  const rows = left.length + 1;
  const cols = right.length + 1;
  const table = Array.from({ length: rows }, () => new Uint32Array(cols));
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const output = [];
  let i = 0; let j = 0;
  while ((i < left.length || j < right.length) && output.length < maxLines) {
    if (i < left.length && j < right.length && left[i] === right[j]) { output.push(` ${left[i]}`); i++; j++; }
    else if (j < right.length && (i >= left.length || table[i][j + 1] > table[i + 1][j])) output.push(`+${right[j++]}`);
    else output.push(`-${left[i++]}`);
  }
  if (i < left.length || j < right.length) output.push(' …[diff truncated]');
  return output;
}

export default DiffRenderer;

/** Functional compatibility facade used by generation plans and tests. */
export function renderUnifiedDiff(before = '', after = '', options = {}) {
  if (String(before) === String(after)) return '';
  const renderer = new DiffRenderer(options);
  const edits = diffLines(String(before).split('\n'), String(after).split('\n'), renderer.maxLines);
  const from = options.from || (options.path ? `a/${options.path}` : 'a');
  const to = options.to || (options.path ? `b/${options.path}` : 'b');
  return [`--- ${from}`, `+++ ${to}`, ...edits].join('\n');
}
