'use strict';

function number(value) { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : 0; }
function percent(part, total) { return total > 0 ? Number(((part / total) * 100).toFixed(2)) : 0; }

export class CssCoverageReport {
  constructor(options = {}) {
    this.maxSamples = Math.max(1, Number(options.maxSamples || 10_000));
    this.samples = [];
  }

  ingest(sample = {}) {
    if (!sample || typeof sample !== 'object') throw new TypeError('CSS coverage sample must be an object.');
    if (this.samples.length >= this.maxSamples) this.samples.shift();
    const normalized = structuredClone(sample);
    if ((!Array.isArray(normalized.sheets) || normalized.sheets.length === 0) && Array.isArray(normalized.rules)) {
      const grouped = new Map();
      for (const rule of normalized.rules) { const id = String(rule.sheetId || 'inline'); const sheet = grouped.get(id) || { id, rules: [] }; sheet.rules.push(rule); grouped.set(id, sheet); }
      normalized.sheets = [...grouped.values()];
    }
    this.samples.push(normalized);
    return this.snapshot();
  }

  clear() { this.samples.length = 0; return this; }

  usage(sheetId) {
    const id = String(sheetId);
    const rules = this.snapshot().rules.filter((rule) => rule.sheetId === id);
    const selectors = rules.filter((rule) => rule.state === 'used' && rule.selectorText).map((rule) => rule.selectorText);
    const dynamicPatterns = rules.filter((rule) => rule.state === 'unknown' && rule.selectorText).map((rule) => new RegExp(`^${escapeRegex(rule.selectorText)}$`));
    return Object.freeze({ selectors: Object.freeze(selectors), dynamicPatterns: Object.freeze(dynamicPatterns) });
  }

  snapshot() {
    const rules = new Map();
    const sheets = new Map();
    let scans = 0;
    for (const sample of this.samples) {
      scans++;
      for (const sheet of sample.sheets || []) {
        const sheetId = String(sheet.id || sheet.href || sheet.index || 'inline');
        const sheetState = sheets.get(sheetId) || { id: sheetId, href: sheet.href || null, scans: 0, rules: 0, used: 0, unused: 0, unknown: 0, bytes: 0, usedBytes: 0, unusedBytes: 0, unknownBytes: 0 };
        sheetState.scans++;
        for (const rule of sheet.rules || []) {
          const key = `${sheetId}:${rule.selectorText || rule.index || rules.size}`;
          const current = rules.get(key) || { sheetId, selectorText: rule.selectorText || null, states: new Set(), bytes: 0, seen: 0 };
          current.states.add(String(rule.state || 'unknown'));
          current.bytes = Math.max(current.bytes, number(rule.bytes));
          current.seen++;
          rules.set(key, current);
        }
        sheets.set(sheetId, sheetState);
      }
    }

    const normalizedRules = [];
    for (const entry of rules.values()) {
      const state = entry.states.has('used') ? 'used' : entry.states.has('unknown') ? 'unknown' : 'unused';
      const record = { sheetId: entry.sheetId, selectorText: entry.selectorText, state, bytes: entry.bytes, seen: entry.seen };
      normalizedRules.push(record);
      const sheet = sheets.get(entry.sheetId);
      if (!sheet) continue;
      sheet.rules++;
      sheet.bytes += entry.bytes;
      sheet[state]++;
      sheet[`${state}Bytes`] += entry.bytes;
    }

    const summary = normalizedRules.reduce((out, rule) => {
      out.rules++;
      out.bytes += rule.bytes;
      out[rule.state]++;
      out[`${rule.state}Bytes`] += rule.bytes;
      return out;
    }, { scans, rules: 0, used: 0, unused: 0, unknown: 0, bytes: 0, usedBytes: 0, unusedBytes: 0, unknownBytes: 0 });
    summary.usedPercent = percent(summary.used, summary.rules);
    summary.usedBytePercent = percent(summary.usedBytes, summary.bytes);

    return Object.freeze({
      samples: this.samples.length,
      summary: Object.freeze(summary),
      sheets: Object.freeze([...sheets.values()].map((sheet) => Object.freeze({
        ...sheet,
        usedPercent: percent(sheet.used, sheet.rules),
        usedBytePercent: percent(sheet.usedBytes, sheet.bytes),
      })).sort((a, b) => a.id.localeCompare(b.id))),
      rules: Object.freeze(normalizedRules),
    });
  }
}

function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export default CssCoverageReport;
