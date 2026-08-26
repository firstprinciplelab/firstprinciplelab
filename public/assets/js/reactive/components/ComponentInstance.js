
'use strict';

import { createId, isPlainObject } from '../internal/utils.js';
import { defineComponent } from './ComponentBuilder.js';
import { ErrorBoundary } from './ErrorBoundary.js';
import { SuspenseBoundary } from './SuspenseBoundary.js';

export class ComponentInstance {
  constructor(definition, options = {}) {
    this.definition = defineComponent(definition); this.runtime = options.runtime || null; this.id = options.id || createId(`component:${this.definition.name}`);
    this.parent = options.parent || null; this.scope = options.scope || this.runtime?.scope?.('component', { id: this.id, parent: this.parent?.scope });
    this.target = null; this.root = null; this.props = {}; this.state = null; this.exposed = {}; this.cleanup = null; this.assetOwner = this.id; this.status = 'created';
    this.errorBoundary = new ErrorBoundary(this.definition.errorBoundary); this.suspense = new SuspenseBoundary(typeof this.definition.suspense === 'object' ? this.definition.suspense : { fallback: this.definition.suspense });
  }
  async mount(target, props = {}, slots = {}) {
    if (this.status !== 'created') throw new Error(`Component cannot mount from ${this.status}.`);
    this.target = typeof target === 'string' ? document.querySelector(target) : target; if (!this.target) throw new Error(`Component target not found: ${target}`);
    this.status = 'mounting';
    try {
      this.props = await validateProps(this.definition.props, props);
      if (this.definition.assets.length && this.runtime?.assets) { const tx = this.runtime.assets.begin({ owner: this.assetOwner, signal: this.scope?.signal, context: { component: this } }); tx.plan(this.definition.assets); await tx.preload(); await tx.acquire(); await tx.commit({ releasePrevious: false }); }
      const context = this._context(slots);
      this.definition.lifecycle.beforeMount?.(context);
      if (this.definition.loader) this.state = await this.suspense.run(() => this.definition.loader(context), { onPending: (fallback) => fallback && renderInto(this.target, fallback, context) });
      const setup = await this.definition.setup?.(context); if (setup && isPlainObject(setup)) { this.state = setup.state ?? setup; Object.assign(this.exposed, setup.expose || {}); if (typeof setup.cleanup === 'function') this.cleanup = setup.cleanup; }
      const renderer = this.definition.render || this.definition.template;
      if (renderer) this.root = await renderInto(this.target, typeof renderer === 'function' ? await renderer(context) : renderer, context);
      this.status = 'mounted'; this.definition.lifecycle.mounted?.(context); return this;
    } catch (error) { this.status = 'error'; return this.errorBoundary.capture(error, { component: this, retry: () => this.mount(this.target, props, slots) }); }
  }
  _context(slots) {
    return {
      id: this.id, name: this.definition.name, instance: this, runtime: this.runtime, scope: this.scope, signal: this.scope?.signal,
      props: this.props, slots, state: this.state, emit: (name, detail) => this.emit(name, detail), expose: (values) => Object.assign(this.exposed, values),
      provide: (key, value) => { this._provided ||= new Map(); this._provided.set(key, value); }, inject: (key, fallback) => this._inject(key, fallback),
      effect: (fn, options) => this.runtime?.effect?.(fn, { ...options, scope: this.scope }), onCleanup: (fn) => this.scope?.defer(fn, { type: 'component-cleanup' }),
    };
  }
  _inject(key, fallback) { let current = this.parent; while (current) { if (current._provided?.has(key)) return current._provided.get(key); current = current.parent; } return this.runtime?.resolve?.(key, fallback) ?? fallback; }
  emit(name, detail) { if (this.definition.emits.length && !this.definition.emits.includes(name)) throw new Error(`Component ${this.definition.name} cannot emit undeclared event ${name}`); this.target?.dispatchEvent?.(new CustomEvent(name, { detail, bubbles: true, composed: true })); }
  async update(props = this.props) { if (this.status !== 'mounted') return this; this.definition.lifecycle.beforeUpdate?.(this._context({})); this.props = await validateProps(this.definition.props, props); const renderer = this.definition.render || this.definition.template; if (renderer) this.root = await renderInto(this.target, typeof renderer === 'function' ? await renderer(this._context({})) : renderer, this._context({})); this.definition.lifecycle.updated?.(this._context({})); return this; }
  async close() { if (this.status === 'closed' || this.status === 'unmounting') return; this.status = 'unmounting'; const context = this._context({}); try { await this.definition.lifecycle.beforeUnmount?.(context); await this.cleanup?.(); this.target?.replaceChildren?.(); await this.runtime?.assets?.release?.(this.assetOwner); await this.scope?.close?.(); this.definition.lifecycle.unmounted?.(context); } finally { this.status = 'closed'; } }
}

async function validateProps(schema, input) {
  const output = {}; const source = input || {};
  for (const [name, definition] of Object.entries(schema || {})) {
    let value = source[name];
    if (value === undefined && 'default' in definition) value = typeof definition.default === 'function' ? await definition.default() : definition.default;
    if (value === undefined && definition.required) throw new TypeError(`Required component prop is missing: ${name}`);
    if (definition.coerce) value = await definition.coerce(value);
    if (value != null && definition.type && !matchesType(value, definition.type)) throw new TypeError(`Component prop ${name} does not match its declared type.`);
    if (definition.validate && !(await definition.validate(value))) throw new TypeError(`Component prop ${name} failed validation.`);
    output[name] = value;
  }
  for (const [name, value] of Object.entries(source)) if (!(name in output)) output[name] = value;
  return Object.freeze(output);
}
function matchesType(value, type) { const types = Array.isArray(type) ? type : [type]; return types.some((candidate) => candidate === String ? typeof value === 'string' : candidate === Number ? typeof value === 'number' : candidate === Boolean ? typeof value === 'boolean' : candidate === Array ? Array.isArray(value) : candidate === Object ? isPlainObject(value) : value instanceof candidate); }
async function renderInto(target, value, context) {
  if (value == null) { target.replaceChildren(); return null; }
  if (typeof value === 'string') { target.textContent = value; return target.firstChild; }
  if (value?.nodeType != null) { target.replaceChildren(value); return value; }
  if (typeof value?.mount === 'function') { const mounted = await value.mount(target, context.props, context.slots, { runtime: context.runtime }); context.onCleanup?.(() => mounted.unmount?.()); return mounted.el || target.firstChild; }
  target.textContent = String(value); return target.firstChild;
}
