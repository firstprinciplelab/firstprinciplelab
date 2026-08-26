'use strict';

import { VALIDATION_MODE, VALIDATION_TARGET } from '../../universal/contracts.mjs';
import { UniversalValidatorManager } from '../../universal/UniversalValidatorManager.mjs';
import { byteLength, stableId } from '../../universal/support.mjs';
import { BrowserFormController } from './BrowserFormController.mjs';
import { CrossTabValidationCoordinator } from './CrossTabValidationCoordinator.mjs';
import { RemoteValidationClient } from './RemoteValidationClient.mjs';

export class BrowserValidationRuntime {
  constructor(options = {}) {
    this.options = { mode: options.mode || VALIDATION_MODE.PROGRESSIVE, autoRender: options.autoRender !== false, observe: options.observe !== false, maxManifestBytes: Math.max(1, Number(options.maxManifestBytes || 4 * 1024 * 1024)), ...options };
    this.manager = options.manager || new UniversalValidatorManager({ profile: 'browser', target: VALIDATION_TARGET.BROWSER, ...(options.validator || {}) });
    this.remote = options.remote === false ? null : options.remote instanceof RemoteValidationClient ? options.remote : new RemoteValidationClient({ ...(options.remote || {}), endpoint: options.endpoint || options.remote?.endpoint });
    this.crossTab = options.crossTab === false ? null : options.crossTab instanceof CrossTabValidationCoordinator ? options.crossTab : new CrossTabValidationCoordinator(options.crossTab || {});
    this.schemas = new Map(); this.forms = new Map(); this.started = false; this.closed = false; this.observer = null; this.root = null;
    this.stats = { schemas: 0, manifests: 0, formsMounted: 0, formsUnmounted: 0, scans: 0 };
  }

  registerSchema(id, schema, options = {}) {
    const key = String(id || schema?.id || '').trim(); if (!key) throw new TypeError('Browser validation schema id is required.');
    if (this.schemas.has(key) && options.replace !== true) throw new Error(`Browser validation schema [${key}] is already registered.`);
    const compiled = schema?.kind === 'rawnode.validator.compiled' ? schema : this.manager.compile(schema, { ...options, target: VALIDATION_TARGET.BROWSER });
    this.schemas.set(key, compiled); this.stats.schemas = this.schemas.size; return compiled;
  }
  registerManifest(manifest, options = {}) {
    const text = JSON.stringify(manifest); if (byteLength(text) > this.options.maxManifestBytes) throw new RangeError(`Validator manifest exceeds ${this.options.maxManifestBytes} bytes.`);
    const compiled = this.manager.compile(manifest, { ...options, target: VALIDATION_TARGET.BROWSER });
    this.schemas.set(String(manifest.id), compiled); this.stats.manifests++; this.stats.schemas = this.schemas.size; return compiled;
  }
  async loadManifest(source, options = {}) {
    if (source && typeof source === 'object') return this.registerManifest(source, options);
    const fetcher = options.fetch || globalThis.fetch?.bind(globalThis); if (!fetcher) throw new Error('Fetch is unavailable for validator manifest loading.');
    const response = await fetcher(String(source), { headers: { accept: 'application/json', ...(options.headers || {}) }, credentials: options.credentials || 'same-origin', signal: options.signal });
    if (!response.ok) throw new Error(`Validator manifest request failed with status ${response.status}.`);
    const text = await response.text(); if (byteLength(text) > this.options.maxManifestBytes) throw new RangeError(`Validator manifest exceeds ${this.options.maxManifestBytes} bytes.`);
    return this.registerManifest(JSON.parse(text), options);
  }
  schema(id) { return this.schemas.get(String(id)) || null; }
  compile(schema, options = {}) { return schema?.kind === 'rawnode.validator.compiled' ? schema : this.manager.compile(schema, { ...options, target: VALIDATION_TARGET.BROWSER }); }
  validate(schema, data, context = {}, options = {}) { const compiled = typeof schema === 'string' ? this.schema(schema) : this.compile(schema, options); if (!compiled) throw new Error(`Browser validation schema [${schema}] is not registered.`); return this.manager.engine.validateAsync(compiled, data, this.manager.context({ ...context, target: VALIDATION_TARGET.BROWSER }), options); }
  createForm(form, options = {}) { const schemaId = options.schemaId || form?.dataset?.rnValidator || form?.getAttribute?.('data-validator'); const schema = options.schema || this.schema(schemaId); if (!schema) throw new Error(`Browser validation schema [${schemaId || '(missing)'}] is not registered.`); const existing = this.forms.get(form); if (existing) return existing; const controller = new BrowserFormController({ runtime: this, form, schema, schemaId, compiled: schema?.kind === 'rawnode.validator.compiled' ? schema : undefined, mode: options.mode || form?.dataset?.validationMode || this.options.mode, autoRender: options.autoRender ?? this.options.autoRender, remote: options.remote || this.remote, crossTab: options.crossTab || this.crossTab, ...options }).start(); this.forms.set(form, controller); this.stats.formsMounted++; return controller; }
  detachForm(form) { const controller = this.forms.get(form); if (!controller) return false; controller.close(); this.forms.delete(form); this.stats.formsUnmounted++; return true; }

  async start(root = globalThis.document) {
    if (this.started || this.closed || !root) return this; this.started = true; this.root = root; this.crossTab?.start?.();
    await this.scan(root);
    if (this.options.observe && typeof MutationObserver === 'function') { this.observer = new MutationObserver((records) => { for (const record of records) { for (const node of record.addedNodes || []) if (node.nodeType === 1) void this.scan(node); for (const node of record.removedNodes || []) if (node.nodeType === 1) this.prune(node); } }); this.observer.observe(root.documentElement || root, { childList: true, subtree: true }); }
    emit(root, 'rawnode:validator:started', { runtime: this }); return this;
  }

  async scan(root = this.root || globalThis.document) {
    if (!root) return this; this.stats.scans++;
    const scripts = [];
    if (root.matches?.('script[type="application/json"][data-rn-validator-manifest]')) scripts.push(root);
    for (const node of root.querySelectorAll?.('script[type="application/json"][data-rn-validator-manifest]') || []) scripts.push(node);
    for (const script of scripts) {
      if (script.dataset.rnValidatorLoaded === '1') continue;
      try { const manifest = JSON.parse(script.textContent || '{}'); this.registerManifest(manifest, { replace: true }); script.dataset.rnValidatorLoaded = '1'; }
      catch (error) { emit(script, 'rawnode:validator:manifest-error', { error, script }); }
    }
    const forms = [];
    if (root.matches?.('form[data-rn-validator], form[data-validator]')) forms.push(root);
    for (const form of root.querySelectorAll?.('form[data-rn-validator], form[data-validator]') || []) forms.push(form);
    for (const form of forms) { if (this.forms.has(form)) continue; const id = form.dataset.rnValidator || form.getAttribute('data-validator'); if (!this.schema(id)) continue; try { this.createForm(form); } catch (error) { emit(form, 'rawnode:validator:mount-error', { error, form, schemaId: id }); } }
    return this;
  }
  prune(root) { for (const [form] of this.forms) if (form === root || root.contains?.(form)) this.detachForm(form); }
  snapshot() { return { started: this.started, closed: this.closed, schemas: [...this.schemas].map(([id, schema]) => ({ id, buildId: schema.buildId, fields: schema.fields.length, async: schema.async, portable: schema.portable })), forms: [...this.forms.values()].map((controller) => controller.snapshot()), remote: this.remote?.snapshot?.() || null, crossTab: this.crossTab?.snapshot?.() || null, manager: this.manager.snapshot(), stats: { ...this.stats } }; }
  async close() { if (this.closed) return; this.closed = true; this.observer?.disconnect?.(); this.observer = null; for (const controller of this.forms.values()) controller.close(); this.forms.clear(); this.remote?.close?.(); this.crossTab?.close?.(); await this.manager.close(); this.started = false; emit(this.root, 'rawnode:validator:closed', { runtime: this }); }
}

function emit(target, name, detail) { try { target?.dispatchEvent?.(new CustomEvent(name, { bubbles: false, detail })); } catch {} }
export function createBrowserValidationRuntime(options = {}) { return new BrowserValidationRuntime(options); }
export default BrowserValidationRuntime;
