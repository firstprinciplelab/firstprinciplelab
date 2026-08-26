'use strict';

function safeName(value) {
  const name = String(value || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/\.+/g, '.').replace(/^\.|\.$/g, '');
  if (!name) throw Object.assign(new TypeError('CSS token name is required.'), { code: 'CSS_TOKEN_NAME_REQUIRED' });
  return name;
}
function flatten(input, prefix = '', output = {}) {
  for (const [key, value] of Object.entries(input || {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, path, output);
    else output[path] = value;
  }
  return output;
}
export function tokenVariable(name, prefix = 'rn') { return `--${String(prefix).replace(/[^a-zA-Z0-9_-]/g, '-')}-${safeName(name).replaceAll('.', '-')}`; }

export class TokenRegistry {
  constructor(options = {}) { this.prefix = options.prefix || 'rn'; this.maxTokens = Math.max(1, Number(options.maxTokens || 100_000)); this.values = new Map(); this.frozen = false; this.metrics = options.metrics || null; }
  define(name, value, options = {}) {
    if (this.frozen) throw Object.assign(new Error('CSS token registry is frozen.'), { code: 'CSS_TOKENS_FROZEN' });
    const key = safeName(name); if (!this.values.has(key) && this.values.size >= this.maxTokens) throw Object.assign(new RangeError('CSS token limit exceeded.'), { code: 'CSS_TOKEN_LIMIT' });
    this.values.set(key, Object.freeze({ name:key, value, description: options.description || '', type: options.type || inferType(value), mutable: options.mutable !== false, metadata: Object.freeze({ ...(options.metadata || {}) }) }));
    this.metrics?.gauge?.('tokens', this.values.size); return this;
  }
  defineMany(tokens, options = {}) { for (const [name,value] of Object.entries(flatten(tokens))) this.define(name, value, options); return this; }
  set(name, value) { const key = safeName(name); const current = this.values.get(key); if (!current) return this.define(key, value); if (!current.mutable) throw Object.assign(new Error(`CSS token '${key}' is immutable.`), { code: 'CSS_TOKEN_IMMUTABLE' }); return this.define(key, value, current); }
  get(name, fallback = undefined) { return this.values.get(safeName(name))?.value ?? fallback; }
  has(name) { return this.values.has(safeName(name)); }
  variable(name) { return tokenVariable(name, this.prefix); }
  ref(name, fallback = null) { const variable = this.variable(name); return fallback == null ? `var(${variable})` : `var(${variable}, ${fallback})`; }
  entries() { return [...this.values.values()]; }
  toCss(selector = ':root', values = null) { const source = values ? flatten(values) : Object.fromEntries(this.entries().map((entry) => [entry.name, entry.value])); const lines = Object.entries(source).map(([name,value]) => `  ${this.variable(name)}: ${normalizeValue(value)};`); return lines.length ? `${selector} {\n${lines.join('\n')}\n}` : ''; }
  freeze() { this.frozen = true; return this; }
  snapshot() { return { prefix:this.prefix, frozen:this.frozen, count:this.values.size, tokens:this.entries().map((entry) => ({ ...entry, metadata:{...entry.metadata}, variable:this.variable(entry.name) })) }; }
}
function inferType(value) { if (typeof value === 'number') return 'number'; const s=String(value); if (/^#|^(?:rgb|hsl|oklch|lab)\(/i.test(s)) return 'color'; if (/^-?\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|ch|ex|cm|mm|in|pt|pc)$/i.test(s)) return 'dimension'; return 'string'; }
function normalizeValue(value) { if (value == null) return ''; if (Array.isArray(value)) return value.join(' '); return String(value).replace(/[\0\r\n]/g, ' ').trim(); }
export { flatten as flattenTokens };
export default TokenRegistry;
