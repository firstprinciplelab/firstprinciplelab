'use strict';
// src/redis/observability/prometheus.js
function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}

function labelsText(labels, extra = null) {
  const merged = { ...(labels || {}), ...(extra || {}) };
  const entries = Object.entries(merged);
  if (!entries.length) return '';
  return `{${entries.map(([key, value]) => `${key}="${escapeLabel(value)}"`).join(',')}}`;
}

export function formatPrometheus(snapshot) {
  if (!snapshot) return '';
  const lines = [];

  for (const entry of snapshot.counters || []) {
    lines.push(`# TYPE ${entry.name} counter`);
    lines.push(`${entry.name}${labelsText(entry.labels)} ${Number(entry.value) || 0}`);
  }

  for (const entry of snapshot.gauges || []) {
    lines.push(`# TYPE ${entry.name} gauge`);
    lines.push(`${entry.name}${labelsText(entry.labels)} ${Number(entry.value) || 0}`);
  }

  for (const entry of snapshot.histograms || []) {
    lines.push(`# TYPE ${entry.name} histogram`);
    let cumulative = 0;
    for (let i = 0; i < entry.buckets.length; i++) {
      cumulative += entry.counts[i] || 0;
      lines.push(`${entry.name}_bucket${labelsText(entry.labels, { le: entry.buckets[i] })} ${cumulative}`);
    }
    cumulative += entry.counts[entry.counts.length - 1] || 0;
    lines.push(`${entry.name}_bucket${labelsText(entry.labels, { le: '+Inf' })} ${cumulative}`);
    lines.push(`${entry.name}_sum${labelsText(entry.labels)} ${entry.sum || 0}`);
    lines.push(`${entry.name}_count${labelsText(entry.labels)} ${entry.count || 0}`);
  }

  return `${lines.join('\n')}\n`;
}

export default formatPrometheus;
