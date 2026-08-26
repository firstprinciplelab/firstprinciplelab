'use strict';

// src/view/errors/ViewError.js

import { readFile } from 'node:fs/promises';

function toInt(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseStackLocation(stack, filePath) {
  if (!stack || !filePath) return { line: null, column: null };

  const normalized = String(filePath).replace(/\\/g, '/');
  const rx = new RegExp(`${escapeRegex(normalized)}:(\\d+):(\\d+)`);
  const match = rx.exec(String(stack).replace(/\\/g, '/'));

  if (!match) return { line: null, column: null };

  return {
    line: toInt(match[1]),
    column: toInt(match[2]),
  };
}

async function makeSourceFrame(filePath, line, column, radius = 3) {
  if (!filePath || !line) return null;

  try {
    const source = await readFile(filePath, 'utf8');
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    const start = Math.max(1, line - radius);
    const end = Math.min(lines.length, line + radius);
    const width = String(end).length;
    const out = [];

    for (let n = start; n <= end; n++) {
      const mark = n === line ? '>' : ' ';
      out.push(`${mark} ${String(n).padStart(width, ' ')} | ${lines[n - 1] ?? ''}`);
      if (n === line && column && column > 0) {
        out.push(`  ${' '.repeat(width)} | ${' '.repeat(Math.max(0, column - 1))}^`);
      }
    }

    return out.join('\n');
  } catch {
    return null;
  }
}

/**
 * RawNode View diagnostic error.
 * Keeps the original error in `.cause`, while adding view-specific context.
 */
export class RawViewError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = 'RawViewError';
    this.code = options.code || 'RAWNODE_VIEW_ERROR';
    this.viewName = options.viewName || null;
    this.filePath = options.filePath || null;
    this.operation = options.operation || null;
    this.compiler = options.compiler || null;
    this.target = options.target || null;
    this.hydrate = options.hydrate ?? null;
    this.line = options.line ?? null;
    this.column = options.column ?? null;
    this.sourceFrame = options.sourceFrame || null;
    this.componentStack = Array.isArray(options.componentStack) ? options.componentStack.slice() : [];
    this.includeStack = Array.isArray(options.includeStack) ? options.includeStack.slice() : [];
    this.parentLayout = options.parentLayout || null;
    this.suggestion = options.suggestion || null;
    this.execution = options.execution || null;
    this.originalName = options.cause?.name || null;
    this.originalStack = options.cause?.stack || null;
  }

  static async from(error, options = {}) {
    if (error instanceof RawViewError) return error;

    const loc = parseStackLocation(error?.stack, options.filePath);
    const line = options.line ?? loc.line;
    const column = options.column ?? loc.column;
    const sourceFrame = options.sourceFrame ?? await makeSourceFrame(options.filePath, line, column);
    const name = options.viewName ? ` while rendering "${options.viewName}"` : '';
    const message = `[rawnode-view] ${error?.message || String(error)}${name}`;

    return new RawViewError(message, {
      ...options,
      cause: error,
      line,
      column,
      sourceFrame,
    });
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      viewName: this.viewName,
      filePath: this.filePath,
      operation: this.operation,
      compiler: this.compiler,
      target: this.target,
      hydrate: this.hydrate,
      line: this.line,
      column: this.column,
      sourceFrame: this.sourceFrame,
      componentStack: this.componentStack,
      includeStack: this.includeStack,
      parentLayout: this.parentLayout,
      suggestion: this.suggestion,
      execution: this.execution,
      originalName: this.originalName,
    };
  }
}

export default RawViewError;
