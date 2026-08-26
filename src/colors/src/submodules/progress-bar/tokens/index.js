
'use strict';
import { visibleLength } from "../width/index.js";

// moved import for { visibleLength }

function humanTime(ms) {
  if (ms < 0) return '0s';
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const sec = s % 60;
  if (m < 60) return `${m}m ${sec}s`;
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h}h ${min}m`;
}

function humanBytes(n) {
  const units = ['B','KB','MB','GB','TB'];
  let idx = 0; let val = n;
  while (val >= 1024 && idx < units.length - 1) { val = val / 1024; idx += 1; }
  return `${val.toFixed(val >= 10 ? 0 : 1)} ${units[idx]}`;
}

function compileFormat(fmt) {
  // Single-pass parser into [{type:'str',value}, {type:'tok',name}]
  const out = [];
  let i = 0;
  while (i < fmt.length) {
    const c = fmt[i];
    if (c === '{') {
      const end = fmt.indexOf('}', i + 1);
      if (end !== -1) {
        const name = fmt.slice(i + 1, end).trim();
        out.push({ type: 'tok', name });
        i = end + 1;
        continue;
      }
    }
    // accumulate literal
    let j = i + 1;
    while (j < fmt.length && fmt[j] !== '{') j += 1;
    out.push({ type: 'str', value: fmt.slice(i, j) });
    i = j;
  }
  return out;
}

function defaultTokens() {
  return Object.create(null);
}

function installBuiltins(reg) {
  reg.bar = (ctx) => ctx.__bar(); // special-cased by bar core
  reg.percent = (ctx) => (ctx.total > 0 ? Math.min(100, Math.floor((ctx.value / ctx.total) * 100)) : 0) + '%';
  reg.value = (ctx) => String(ctx.value);
  reg.total = (ctx) => (ctx.total > 0 ? String(ctx.total) : '');
  reg.remaining = (ctx) => (ctx.total > 0 ? String(Math.max(0, ctx.total - ctx.value)) : '');
  reg.elapsed = (ctx) => humanTime(ctx.elapsedMs);
  reg.eta = (ctx) => (ctx.etaMs >= 0 ? humanTime(ctx.etaMs) : '');
  reg.rate = (ctx) => (ctx.rate > 0 ? `${ctx.rate.toFixed(1)}/s` : '');
  reg.speed = (ctx) => (ctx.speedBytes > 0 ? humanBytes(ctx.speedBytes) + '/s' : '');
  reg.spinner = (ctx) => ctx.__spinner();
  reg.msg = (ctx) => (typeof ctx.msg === 'string' ? ctx.msg : '');
  reg.name = (ctx) => (typeof ctx.name === 'string' ? ctx.name : '');
  reg.time = () => new Date().toLocaleTimeString();
  reg.bytes = (ctx) => humanBytes(ctx.value);
  reg.throughput = (ctx) => (ctx.elapsedMs > 0 ? humanBytes((ctx.value * 1000) / ctx.elapsedMs) + '/s' : '');
}

export default {
  visibleLength,
  compileFormat,
  defaultTokens,
  installBuiltins,
  humanTime,
  humanBytes,
};
