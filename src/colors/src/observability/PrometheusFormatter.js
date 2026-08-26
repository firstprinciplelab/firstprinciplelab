'use strict';

function cleanMetricName(value) {
  return String(value || 'unknown').replace(/[^a-zA-Z0-9_:]/g, '_');
}

function escapeLabelValue(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

function splitKey(key) {
  const source = String(key || 'unknown');
  const index = source.indexOf('{');
  if (index === -1 || !source.endsWith('}')) return { name: source, labels: '' };

  const name = source.slice(0, index);
  const raw = source.slice(index + 1, -1);
  const labels = raw
    .split(',')
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf('=');
      const keyName = separator === -1 ? part : part.slice(0, separator);
      const encoded = separator === -1 ? '' : part.slice(separator + 1);
      let decoded = encoded;
      try { decoded = decodeURIComponent(encoded); } catch {}
      return `${cleanMetricName(keyName)}="${escapeLabelValue(decoded)}"`;
    })
    .join(',');

  return { name, labels: labels ? `{${labels}}` : '' };
}

function metricName(prefix, name) {
  const clean = cleanMetricName(name);
  return clean.startsWith(`${prefix}_`) ? clean : `${prefix}_${clean}`;
}

function typeLine(lines, seen, metric, type) {
  if (seen.has(metric)) return;
  seen.add(metric);
  lines.push(`# TYPE ${metric} ${type}`);
}

export function formatPrometheus(snapshot = {}, options = {}) {
  const prefix = cleanMetricName(options.prefix || 'rawnode_colors');
  const lines = [];
  const typed = new Set();

  const emit = (key, value, type = 'counter', suffix = '') => {
    const { name, labels } = splitKey(key);
    const metric = `${metricName(prefix, name)}${suffix}`;
    typeLine(lines, typed, metric, type);
    lines.push(`${metric}${labels} ${Number(value) || 0}`);
  };

  for (const [key, value] of Object.entries(snapshot.counters || {})) emit(key, value, 'counter');
  for (const [key, value] of Object.entries(snapshot.gauges || {})) emit(key, value, 'gauge');

  for (const [key, value] of Object.entries(snapshot.histograms || {})) {
    emit(key, value.count, 'counter', '_count');
    emit(key, value.sum, 'gauge', '_sum');
    emit(key, value.min, 'gauge', '_min');
    emit(key, value.max, 'gauge', '_max');
    emit(key, value.avg, 'gauge', '_avg');
  }

  emit('uptime_ms', snapshot.uptime_ms ?? snapshot.uptimeMs ?? 0, 'gauge');
  return `${lines.join('\n')}\n`;
}

export default formatPrometheus;
