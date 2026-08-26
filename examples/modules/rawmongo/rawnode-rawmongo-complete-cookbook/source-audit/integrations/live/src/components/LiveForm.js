// src/rawnode-live/src/components/LiveForm.js
'use strict';

function getPath(obj, path) {
  const parts = String(path || '').split('.').filter(Boolean);
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

function setPath(obj, path, value) {
  const parts = String(path || '').split('.').filter(Boolean);
  if (!parts.length) return obj;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
}

export class LiveForm {
  constructor(initial = {}) {
    this.data = { ...(initial || {}) };
    this.initial = { ...(initial || {}) };
    this.rulesMap = {};
    this.errors = {};
    this.touched = {};
    this.dirty = {};
    this.submitAction = null;
  }

  rules(rules = {}) { this.rulesMap = { ...(rules || {}) }; return this; }
  submit(action) { this.submitAction = String(action || ''); return this; }

  set(path, value) {
    setPath(this.data, path, value);
    setPath(this.touched, path, true);
    setPath(this.dirty, path, getPath(this.initial, path) !== value);
    return this;
  }

  get(path, fallback = undefined) {
    const value = getPath(this.data, path);
    return value === undefined ? fallback : value;
  }

  reset(next = null) {
    this.data = { ...((next || this.initial) || {}) };
    this.errors = {};
    this.touched = {};
    this.dirty = {};
    return this;
  }

  validate() {
    this.errors = {};
    for (const [field, ruleSpec] of Object.entries(this.rulesMap || {})) {
      const value = this.get(field);
      const rules = Array.isArray(ruleSpec) ? ruleSpec : String(ruleSpec || '').split('|').filter(Boolean);
      for (const rule of rules) {
        const [name, rawArg] = String(rule).split(':');
        const arg = rawArg == null ? null : Number.isFinite(Number(rawArg)) ? Number(rawArg) : rawArg;
        const message = this._checkRule(name, value, arg, field);
        if (message) {
          this.errors[field] = message;
          break;
        }
      }
    }
    return Object.keys(this.errors).length === 0;
  }

  toJSON() {
    return { data: this.data, errors: this.errors, touched: this.touched, dirty: this.dirty };
  }

  _checkRule(name, value, arg, field) {
    if (name === 'required' && (value == null || value === '')) return `${field} is required.`;
    if (name === 'string' && value != null && typeof value !== 'string') return `${field} must be a string.`;
    if (name === 'number' && value != null && !Number.isFinite(Number(value))) return `${field} must be a number.`;
    if (name === 'email' && value && !/^\S+@\S+\.\S+$/.test(String(value))) return `${field} must be a valid email.`;
    if (name === 'min') {
      if (typeof value === 'string' && value.length < arg) return `${field} must be at least ${arg} characters.`;
      if (Number.isFinite(Number(value)) && Number(value) < arg) return `${field} must be at least ${arg}.`;
    }
    if (name === 'max') {
      if (typeof value === 'string' && value.length > arg) return `${field} must be at most ${arg} characters.`;
      if (Number.isFinite(Number(value)) && Number(value) > arg) return `${field} must be at most ${arg}.`;
    }
    return null;
  }
}

export function form(initial = {}) {
  return new LiveForm(initial);
}
