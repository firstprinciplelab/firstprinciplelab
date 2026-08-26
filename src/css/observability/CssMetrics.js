'use strict';

function metric(name) { return String(name).replace(/[^a-zA-Z0-9_:]/g, '_'); }
export class CssMetrics {
  constructor(options = {}) { this.enabled = options.enabled !== false; this.prefix = metric(options.prefix || 'rawnode_css'); this.counters = new Map(); this.gauges = new Map(); this.histograms = new Map(); this.historyLimit = Math.max(0, Number(options.historyLimit ?? 256)); }
  inc(name, value = 1) { if (!this.enabled) return; const key = metric(name); this.counters.set(key, (this.counters.get(key) || 0) + Number(value || 0)); }
  gauge(name, value) { if (this.enabled) this.gauges.set(metric(name), Number(value) || 0); }
  observe(name, value) { if (!this.enabled) return; const key = metric(name); const list = this.histograms.get(key) || []; list.push(Number(value) || 0); if (this.historyLimit && list.length > this.historyLimit) list.splice(0, list.length - this.historyLimit); this.histograms.set(key, list); }
  snapshot() { return { enabled: this.enabled, prefix: this.prefix, counters: Object.fromEntries(this.counters), gauges: Object.fromEntries(this.gauges), histograms: Object.fromEntries([...this.histograms].map(([k,v]) => [k, summary(v)])) }; }
  prometheus() { const lines = []; for (const [k,v] of this.counters) lines.push(`${this.prefix}_${k} ${v}`); for (const [k,v] of this.gauges) lines.push(`${this.prefix}_${k} ${v}`); for (const [k,v] of this.histograms) { const s = summary(v); lines.push(`${this.prefix}_${k}_count ${s.count}`, `${this.prefix}_${k}_sum ${s.sum}`, `${this.prefix}_${k}_max ${s.max}`); } return `${lines.join('\n')}\n`; }
}
function summary(values) { if (!values.length) return { count:0,sum:0,min:0,max:0,avg:0 }; let sum=0,min=Infinity,max=-Infinity; for (const n of values) { sum+=n; min=Math.min(min,n); max=Math.max(max,n); } return { count:values.length,sum,min,max,avg:sum/values.length }; }
export default CssMetrics;
