'use strict';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { relativePosix } from '../internal/paths.mjs';
import { GlobMatcher } from '../discovery/GlobMatcher.mjs';

function scriptPath(url) {
  if (!url) return null;
  if (url.startsWith('file://')) {
    try { return fileURLToPath(url); } catch { return null; }
  }
  if (path.isAbsolute(url)) return url;
  return null;
}

function effectiveSegments(ranges) {
  const events = new Map();
  for (const range of ranges) {
    const start = Math.max(0, Number(range.startOffset) || 0);
    const end = Math.max(start, Number(range.endOffset) || start);
    if (end <= start) continue;
    const normalized = { startOffset: start, endOffset: end, count: Number(range.count) || 0, span: end - start };
    const startEvent = events.get(start) || { start: [], end: [] };
    startEvent.start.push(normalized);
    events.set(start, startEvent);
    const endEvent = events.get(end) || { start: [], end: [] };
    endEvent.end.push(normalized);
    events.set(end, endEvent);
  }
  const positions = Array.from(events.keys()).sort((a, b) => a - b);
  const active = new Set();
  const output = [];
  for (let index = 0; index < positions.length - 1; index++) {
    const position = positions[index];
    const event = events.get(position);
    for (const range of event.end) active.delete(range);
    for (const range of event.start) active.add(range);
    const next = positions[index + 1];
    if (next <= position || active.size === 0) continue;
    let selected = null;
    for (const range of active) {
      if (!selected || range.span < selected.span || (range.span === selected.span && range.count < selected.count)) selected = range;
    }
    output.push({ startOffset: position, endOffset: next, count: selected?.count || 0 });
  }
  return output;
}

function addSegmentToLines(lineStarts, lineHits, executableLines, segment) {
  const startLine = offsetToLine(lineStarts, segment.startOffset);
  const endLine = offsetToLine(lineStarts, Math.max(segment.startOffset, segment.endOffset - 1));
  for (let line = startLine; line <= endLine; line++) {
    executableLines.add(line);
    lineHits[line] = Math.max(lineHits[line], segment.count);
  }
}

export class CoverageMerger {
  constructor(configuration) {
    this.config = configuration.coverage;
    this.rootDir = configuration.rootDir;
    this.scripts = new Map();
    this.includeMatcher = new GlobMatcher(this.config.include || []);
    this.excludeMatcher = new GlobMatcher(this.config.exclude || []);
  }

  add(entries = []) {
    for (const script of entries || []) {
      const file = scriptPath(script.url);
      if (!file) continue;
      const relative = relativePosix(this.rootDir, file);
      if (relative.startsWith('..') || relative.includes('/node_modules/')) continue;
      if (!this.config.includeTests && this.excludeMatcher.matches(relative)) continue;
      if (this.config.include?.length && !this.includeMatcher.matches(relative)) continue;
      let record = this.scripts.get(file);
      if (!record) { record = { file, url: script.url, functions: new Map() }; this.scripts.set(file, record); }
      for (const fn of script.functions || []) {
        const fnKey = `${fn.functionName}\0${fn.ranges?.[0]?.startOffset || 0}\0${fn.ranges?.[0]?.endOffset || 0}`;
        let merged = record.functions.get(fnKey);
        if (!merged) { merged = { functionName: fn.functionName, isBlockCoverage: fn.isBlockCoverage, ranges: new Map() }; record.functions.set(fnKey, merged); }
        for (const range of fn.ranges || []) {
          const key = `${range.startOffset}:${range.endOffset}`;
          const previous = merged.ranges.get(key);
          if (previous) previous.count += range.count;
          else merged.ranges.set(key, { ...range });
        }
      }
    }
  }

  async report() {
    const files = [];
    let totalLines = 0, coveredLines = 0, totalFunctions = 0, coveredFunctions = 0, totalRanges = 0, coveredRanges = 0;
    for (const record of this.scripts.values()) {
      let source;
      try { source = await readFile(record.file, 'utf8'); } catch { continue; }
      const lineStarts = [0];
      for (let index = 0; index < source.length; index++) if (source.charCodeAt(index) === 10) lineStarts.push(index + 1);
      const lineHits = new Uint32Array(lineStarts.length);
      const executableLines = new Set();
      const functions = [];
      const allRanges = [];
      for (const fn of record.functions.values()) {
        const ranges = Array.from(fn.ranges.values()).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
        const root = ranges[0];
        totalFunctions++;
        if (root?.count > 0) coveredFunctions++;
        functions.push({
          name: fn.functionName || '(anonymous)',
          count: root?.count || 0,
          startOffset: root?.startOffset || 0,
          endOffset: root?.endOffset || 0,
          line: offsetToLine(lineStarts, root?.startOffset || 0) + 1,
        });
        for (const range of ranges) {
          totalRanges++;
          if (range.count > 0) coveredRanges++;
          allRanges.push(range);
        }
      }
      for (const segment of effectiveSegments(allRanges)) addSegmentToLines(lineStarts, lineHits, executableLines, segment);
      const executable = Array.from(executableLines)
        .sort((a, b) => a - b)
        .map((index) => ({ line: index + 1, count: lineHits[index] }))
        .filter((entry) => source.slice(lineStarts[entry.line - 1], lineStarts[entry.line] ?? source.length).trim().length > 0);
      const fileTotalLines = executable.length;
      const fileCoveredLines = executable.filter((entry) => entry.count > 0).length;
      totalLines += fileTotalLines;
      coveredLines += fileCoveredLines;
      files.push({
        file: record.file,
        relative: relativePosix(this.rootDir, record.file),
        lines: {
          total: fileTotalLines,
          covered: fileCoveredLines,
          percent: percent(fileCoveredLines, fileTotalLines),
          hits: executable,
          uncovered: executable.filter((entry) => entry.count === 0).map((entry) => entry.line),
        },
        functions,
      });
    }
    files.sort((a, b) => a.relative.localeCompare(b.relative));
    return {
      files,
      summary: {
        lines: { total: totalLines, covered: coveredLines, percent: percent(coveredLines, totalLines) },
        functions: { total: totalFunctions, covered: coveredFunctions, percent: percent(coveredFunctions, totalFunctions) },
        ranges: { total: totalRanges, covered: coveredRanges, percent: percent(coveredRanges, totalRanges) },
      },
    };
  }

  checkThresholds(report) {
    const failures = [];
    for (const metric of ['lines', 'functions', 'ranges']) {
      const minimum = Number(this.config.thresholds?.[metric]) || 0;
      if (report.summary[metric].percent < minimum) failures.push({ metric, minimum, actual: report.summary[metric].percent });
    }
    return { ok: failures.length === 0, failures };
  }

  async write(report) {
    const directory = this.config.outputDir;
    await mkdir(directory, { recursive: true });
    const reporters = new Set(this.config.reporters || []);
    if (reporters.has('json')) await writeFile(path.join(directory, 'coverage-final.json'), `${JSON.stringify(report, null, 2)}\n`);
    if (reporters.has('lcov')) await writeFile(path.join(directory, 'lcov.info'), formatLcov(report));
    if (reporters.has('html')) await writeFile(path.join(directory, 'index.html'), formatCoverageHtml(report), 'utf8');
    return directory;
  }
}

function offsetToLine(starts, offset) {
  let low = 0, high = starts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (starts[mid] <= offset) low = mid + 1;
    else high = mid - 1;
  }
  return Math.max(0, high);
}
function percent(covered, total) { return total === 0 ? 100 : Number(((covered / total) * 100).toFixed(2)); }

export function formatCoverageText(report) {
  const lines = ['File | Lines | Functions', '-----|-------|----------'];
  for (const file of report.files) {
    const functions = file.functions.length ? percent(file.functions.filter((fn) => fn.count > 0).length, file.functions.length) : 100;
    lines.push(`${file.relative} | ${file.lines.percent.toFixed(2)}% | ${functions.toFixed(2)}%`);
  }
  lines.push(`All files | ${report.summary.lines.percent.toFixed(2)}% | ${report.summary.functions.percent.toFixed(2)}%`);
  return lines.join('\n');
}


function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function formatCoverageHtml(report) {
  const rows = report.files.map((file) => `<tr><td>${escapeHtml(file.relative)}</td><td>${file.lines.percent.toFixed(2)}%</td><td>${percent(file.functions.filter((fn) => fn.count > 0).length, file.functions.length).toFixed(2)}%</td><td>${escapeHtml(file.lines.uncovered.join(', '))}</td></tr>`).join('');
  const data = JSON.stringify(report).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta charset="utf-8"><title>RawNode Test Coverage</title><style>body{font-family:system-ui,sans-serif;margin:2rem;color:#18202a}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d7dde5;padding:.6rem;text-align:left}th{background:#f5f7fa}code{white-space:pre-wrap}</style></head><body><h1>RawNode Test Coverage</h1><p>Lines ${report.summary.lines.percent.toFixed(2)}% · Functions ${report.summary.functions.percent.toFixed(2)}% · Ranges ${report.summary.ranges.percent.toFixed(2)}%</p><table><thead><tr><th>File</th><th>Lines</th><th>Functions</th><th>Uncovered lines</th></tr></thead><tbody>${rows}</tbody></table><script type="application/json" id="rawnode-coverage-data">${data}</script></body></html>`;
}

export function formatLcov(report) {
  const output = [];
  for (const file of report.files) {
    output.push('TN:');
    output.push(`SF:${file.file}`);
    for (const hit of file.lines.hits) output.push(`DA:${hit.line},${hit.count}`);
    output.push(`LF:${file.lines.total}`);
    output.push(`LH:${file.lines.covered}`);
    file.functions.forEach((fn, index) => {
      const line = fn.line || 1;
      output.push(`FN:${line},${fn.name || `(anonymous_${index})`}`);
      output.push(`FNDA:${fn.count},${fn.name || `(anonymous_${index})`}`);
    });
    output.push(`FNF:${file.functions.length}`);
    output.push(`FNH:${file.functions.filter((fn) => fn.count > 0).length}`);
    output.push('end_of_record');
  }
  return `${output.join('\n')}\n`;
}
