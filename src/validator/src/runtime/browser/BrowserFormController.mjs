'use strict';

import { VALIDATION_MODE } from '../../universal/contracts.mjs';
import { createOperationId, normalizePath, pathToString, setPath, stableId } from '../../universal/support.mjs';
import { NativeConstraintBridge } from './NativeConstraintBridge.mjs';

function emit(target, name, detail) { try { target?.dispatchEvent?.(new CustomEvent(name, { bubbles: true, composed: true, detail })); } catch {} }
function cssEscape(value) { return globalThis.CSS?.escape ? CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&'); }
function normalizeResult(result) { const value = typeof result?.toJSON === 'function' ? result.toJSON() : result || {}; const valid = value.valid ?? value.isValid ?? false; return { ...value, valid: Boolean(valid), isValid: Boolean(value.isValid ?? valid), issues: Array.isArray(value.issues) ? value.issues : [], errors: value.errors || {}, pending: Array.isArray(value.pending) ? value.pending : [] }; }
function issuesFor(result, field) { return (result?.issues || []).filter((issue) => issue.field === field || pathToString(issue.path || []) === field); }
function unique(values) { return [...new Set(values.filter(Boolean))]; }

export class BrowserFormController {
  constructor(options = {}) {
    if (!options.runtime) throw new TypeError('BrowserFormController requires a BrowserValidationRuntime.');
    if (!options.form) throw new TypeError('BrowserFormController requires a form element.');
    this.runtime = options.runtime;
    this.form = options.form;
    this.schema = options.schema;
    this.schemaId = options.schemaId || options.schema?.id || this.form.dataset.rnValidator || this.form.getAttribute('data-validator');
    this.compiled = options.compiled || this.runtime.compile(this.schema || this.runtime.schema(this.schemaId));
    this.mode = options.mode || this.form.dataset.validationMode || this.runtime.options.mode || VALIDATION_MODE.PROGRESSIVE;
    this.validateOn = new Set(options.validateOn || ['input', 'blur', 'submit']);
    this.debounceMs = Math.max(0, Number(options.debounceMs ?? 180));
    this.autoRender = options.autoRender !== false;
    this.focusInvalid = options.focusInvalid !== false;
    this.remote = options.remote || this.runtime.remote;
    this.native = options.nativeBridge || new NativeConstraintBridge(options.native || {});
    this.crossTab = options.crossTab || this.runtime.crossTab || null;
    this.fieldStates = new Map();
    this.revisions = new Map();
    this.controllers = new Map();
    this.timers = new Map();
    this.latestResult = null;
    this.started = false;
    this.closed = false;
    this.abort = null;
    this.submitBypass = false;
    this.stats = { validations: 0, local: 0, remote: 0, stale: 0, cancelled: 0, submissionsBlocked: 0 };
    for (const field of this.compiled.fields || []) this.fieldStates.set(field.field, createFieldState(field.field));
  }

  start() {
    if (this.started || this.closed) return this;
    this.started = true; this.abort = new AbortController(); const signal = this.abort.signal;
    this.native.apply(this.form, this.compiled);
    this.form.setAttribute('novalidate', 'novalidate');
    this.form.addEventListener('input', (event) => this.onInput(event), { signal });
    this.form.addEventListener('change', (event) => this.onChange(event), { signal });
    this.form.addEventListener('focusout', (event) => this.onBlur(event), { signal });
    this.form.addEventListener('submit', (event) => this.onSubmit(event), { signal });
    emit(this.form, 'rawnode:validation:mounted', { controller: this, schemaId: this.compiled.id });
    return this;
  }

  onInput(event) {
    const field = event.target?.name;
    if (!field) return;
    const state = this.state(field); state.dirty = true; state.value = readControlValue(this.form, field);
    if (this.validateOn.has('input')) this.schedule(field);
  }
  onChange(event) { const field = event.target?.name; if (!field) return; const state = this.state(field); state.dirty = true; state.value = readControlValue(this.form, field); if (this.validateOn.has('change')) void this.validateField(field); }
  onBlur(event) { const field = event.target?.name; if (!field) return; const state = this.state(field); state.touched = true; state.visited = true; if (this.validateOn.has('blur')) void this.validateField(field); }
  async onSubmit(event) {
    if (this.submitBypass) { this.submitBypass = false; return; }
    if (!this.validateOn.has('submit')) return;
    event.preventDefault();
    const result = await this.validate({ mode: this.mode });
    if (!result.valid || (result.pending || []).length) { this.stats.submissionsBlocked++; if (this.focusInvalid) this.focusFirstError(); emit(this.form, 'rawnode:validation:submit-blocked', { controller: this, result }); return; }
    emit(this.form, 'rawnode:validation:submit-valid', { controller: this, result });
    if (typeof this.runtime.options.onValidSubmit === 'function') return await this.runtime.options.onValidSubmit({ form: this.form, result, data: this.collect(), controller: this });
    this.submitBypass = true;
    if (typeof this.form.requestSubmit === 'function') this.form.requestSubmit(event.submitter || undefined); else this.form.submit();
  }

  schedule(field, options = {}) {
    clearTimeout(this.timers.get(field));
    const timer = setTimeout(() => { this.timers.delete(field); void this.validateField(field, options); }, Number(options.debounceMs ?? this.debounceMs));
    this.timers.set(field, timer);
    return timer;
  }

  async validateField(field, options = {}) {
    const name = String(field); const affected = this.compiled.affected?.([name]) || [name];
    return await this.runValidation({ ...options, fieldMask: affected, trigger: options.trigger || 'field', field: name });
  }
  async validate(options = {}) { return await this.runValidation({ ...options, fieldMask: options.fieldMask || null, trigger: options.trigger || 'form' }); }

  async runValidation(options = {}) {
    const key = options.field || '$form';
    const revision = (this.revisions.get(key) || 0) + 1; this.revisions.set(key, revision);
    this.controllers.get(key)?.abort?.(Object.assign(new Error('Superseded validation.'), { code: 'VALIDATION_SUPERSEDED' }));
    const controller = new AbortController(); this.controllers.set(key, controller);
    const data = this.collect(); const mode = options.mode || this.mode;
    this.markValidating(options.fieldMask, true, revision);
    this.stats.validations++;
    emit(this.form, 'rawnode:validation:started', { controller: this, field: options.field || null, fieldMask: options.fieldMask, revision, mode });
    try {
      let local = null; let remote = null;
      if (mode !== VALIDATION_MODE.AUTHORITATIVE) {
        local = normalizeResult(await this.runtime.validate(this.compiled, data, { signal: controller.signal, revision, mode, target: 'browser' }, { fieldMask: options.fieldMask, revision, mode, operationId: createOperationId('browser-validation') }));
        this.stats.local++;
      }
      const requiresRemote = mode === VALIDATION_MODE.AUTHORITATIVE || mode === VALIDATION_MODE.HYBRID || (local?.pending || []).length > 0;
      if (requiresRemote && this.remote) {
        const request = { schemaId: this.compiled.id, schemaBuildId: this.compiled.buildId, revision, fieldMask: options.fieldMask, mode, data };
        const cacheKey = this.remote.cacheKey?.(request) || stableId(request, 'remote-validation');
        remote = this.crossTab?.get?.(cacheKey) || null;
        if (!remote) {
          remote = normalizeResult(await this.remote.validate(request, { signal: controller.signal }));
          this.crossTab?.publish?.(cacheKey, remote);
          this.stats.remote++;
        }
      }
      if (this.revisions.get(key) !== revision) { this.stats.stale++; return { ...(remote || local || {}), stale: true }; }
      const result = mergeResults(local, remote, mode);
      this.latestResult = result; this.applyResult(result, options.fieldMask, revision);
      emit(this.form, 'rawnode:validation:finished', { controller: this, field: options.field || null, revision, mode, result });
      return result;
    } catch (error) {
      if (controller.signal.aborted) { this.stats.cancelled++; emit(this.form, 'rawnode:validation:cancelled', { controller: this, field: options.field || null, revision, reason: controller.signal.reason }); return { valid: false, stale: true, cancelled: true, issues: [], errors: {}, pending: [] }; }
      emit(this.form, 'rawnode:validation:error', { controller: this, field: options.field || null, revision, error });
      throw error;
    } finally {
      if (this.controllers.get(key) === controller) this.controllers.delete(key);
      this.markValidating(options.fieldMask, false, revision);
    }
  }

  applyResult(result, fieldMask = null, revision = null) {
    const selected = fieldMask?.length ? new Set(fieldMask) : null;
    for (const field of this.compiled.fields || []) {
      if (selected && !selected.has(field.field)) continue;
      const state = this.state(field.field); const source = result.fieldStates?.[field.field] || {};
      const issues = issuesFor(result, field.field);
      state.validating = false; state.revision = revision; state.errors = issues.filter((issue) => issue.severity !== 'warning').map((issue) => issue.message); state.warnings = issues.filter((issue) => issue.severity === 'warning').map((issue) => issue.message); state.pending = Boolean(source.pending || (result.pending || []).some((entry) => entry.field === field.field)); state.valid = state.errors.length === 0 && !state.pending; state.invalid = state.errors.length > 0; state.stale = result.stale === true; state.authority = result.authority || null; state.lastValidatedAt = Date.now();
      this.renderField(field.field, state);
    }
    this.renderSummary(result);
    this.form.setAttribute('data-validation-state', (result.valid ?? result.isValid) ? 'valid' : (result.pending || []).length ? 'pending' : 'invalid');
  }

  renderField(field, state) {
    const elements = this.controls(field); for (const element of elements) this.native.setValidity(element, state.errors);
    if (!this.autoRender) return;
    let output = this.form.querySelector?.(`[data-validation-for="${cssEscape(field)}"]`);
    const id = output?.id || `rn-validation-${sanitizeId(this.form.id || 'form')}-${sanitizeId(field)}`;
    if (!output && typeof document !== 'undefined') { output = document.createElement('div'); output.dataset.validationFor = field; output.id = id; output.setAttribute('role', 'alert'); output.setAttribute('aria-live', 'polite'); const anchor = elements.at(-1); anchor?.insertAdjacentElement?.('afterend', output); }
    if (!output) return;
    output.hidden = state.errors.length === 0 && state.warnings.length === 0 && !state.pending;
    output.textContent = state.errors[0] || state.warnings[0] || (state.pending ? 'Checking…' : '');
    output.dataset.validationSeverity = state.errors.length ? 'error' : state.warnings.length ? 'warning' : state.pending ? 'pending' : 'valid';
    for (const element of elements) { const ids = unique([...(element.getAttribute('aria-describedby') || '').split(/\s+/), id]); if (!output.hidden) element.setAttribute('aria-describedby', ids.join(' ')); }
  }

  renderSummary(result) {
    const summary = this.form.querySelector?.('[data-validation-summary]'); if (!summary) return;
    const issues = (result.issues || []).filter((issue) => issue.severity !== 'warning');
    summary.hidden = issues.length === 0;
    summary.setAttribute('role', 'alert'); summary.setAttribute('aria-live', 'assertive');
    summary.replaceChildren?.();
    if (!issues.length || typeof document === 'undefined') { if (!summary.replaceChildren) summary.textContent = ''; return; }
    const title = document.createElement('p'); title.textContent = `${issues.length} validation ${issues.length === 1 ? 'error' : 'errors'} must be corrected.`; summary.append(title);
    const list = document.createElement('ul');
    for (const issue of issues) { const item = document.createElement('li'); const link = document.createElement('a'); link.href = '#'; link.textContent = issue.message; link.addEventListener('click', (event) => { event.preventDefault(); this.controls(issue.field).at(0)?.focus?.(); }); item.append(link); list.append(item); }
    summary.append(list);
  }

  markValidating(fieldMask, value, revision) {
    const selected = fieldMask?.length ? new Set(fieldMask) : null;
    for (const field of this.compiled.fields || []) { if (selected && !selected.has(field.field)) continue; const state = this.state(field.field); if (!value && state.revision != null && state.revision !== revision) continue; state.validating = value; if (value) state.revision = revision; for (const element of this.controls(field.field)) element.setAttribute('aria-busy', value ? 'true' : 'false'); }
    this.form.setAttribute('aria-busy', value ? 'true' : 'false');
  }

  controls(field) { return [...(this.form.querySelectorAll?.(`[name="${cssEscape(field)}"]`) || [])]; }
  state(field) { const key = String(field); if (!this.fieldStates.has(key)) this.fieldStates.set(key, createFieldState(key)); return this.fieldStates.get(key); }
  collect() { return collectForm(this.form); }
  focusFirstError() { const field = [...this.fieldStates.values()].find((state) => state.invalid)?.field; const target = field ? this.controls(field).at(0) : null; target?.focus?.({ preventScroll: false }); target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); return target || null; }
  reset(options = {}) { for (const timer of this.timers.values()) clearTimeout(timer); this.timers.clear(); for (const controller of this.controllers.values()) controller.abort(); this.controllers.clear(); for (const [field] of this.fieldStates) { this.fieldStates.set(field, createFieldState(field)); this.renderField(field, this.fieldStates.get(field)); } if (options.form !== false) this.form.reset?.(); this.latestResult = null; this.renderSummary({ issues: [] }); return this; }
  snapshot() { return { schemaId: this.compiled.id, mode: this.mode, started: this.started, fields: Object.fromEntries([...this.fieldStates].map(([field, state]) => [field, { ...state, errors: [...state.errors], warnings: [...state.warnings] }])), latestResult: this.latestResult, stats: { ...this.stats } }; }
  close() { if (this.closed) return; this.closed = true; this.abort?.abort(); this.abort = null; for (const timer of this.timers.values()) clearTimeout(timer); this.timers.clear(); for (const controller of this.controllers.values()) controller.abort(); this.controllers.clear(); this.started = false; emit(this.form, 'rawnode:validation:unmounted', { controller: this }); }
}

function createFieldState(field) { return { field, value: undefined, dirty: false, touched: false, visited: false, validating: false, pending: false, valid: false, invalid: false, stale: false, errors: [], warnings: [], revision: null, authority: null, lastValidatedAt: null }; }
function sanitizeId(value) { return String(value).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 128); }
function readControlValue(form, field) { const controls = [...(form.elements?.namedItem ? normalizeNamedItem(form.elements.namedItem(field)) : [])]; if (!controls.length) return undefined; if (controls[0].type === 'checkbox') return controls.length === 1 ? controls[0].checked : controls.filter((element) => element.checked).map((element) => element.value); if (controls[0].type === 'radio') return controls.find((element) => element.checked)?.value; if (controls[0].multiple) return [...controls[0].selectedOptions].map((option) => option.value); return controls[0].value; }
function normalizeNamedItem(value) { if (!value) return []; if (typeof RadioNodeList !== 'undefined' && value instanceof RadioNodeList) return [...value]; return [value]; }
export function collectForm(form) { const output = Object.create(null); const entries = new Map(); for (const element of form.elements || []) { if (!element.name || element.disabled || ['submit', 'button', 'reset', 'image'].includes(element.type)) continue; if ((element.type === 'checkbox' || element.type === 'radio') && !element.checked) continue; const value = element.type === 'file' ? (element.multiple ? [...element.files] : element.files?.[0]) : element.multiple ? [...element.selectedOptions].map((option) => option.value) : element.value; const list = entries.get(element.name) || []; Array.isArray(value) ? list.push(...value) : list.push(value); entries.set(element.name, list); }
  for (const [name, values] of entries) setPath(output, normalizePath(name), values.length === 1 ? values[0] : values); return output; }
function mergeResults(local, remote, mode) { if (remote) return { ...(local || {}), ...remote, authority: remote.authority || 'authoritative', local: local || null, remote }; if (local) return local; return { valid: false, authority: mode === VALIDATION_MODE.AUTHORITATIVE ? 'authoritative' : 'provisional', issues: [], errors: {}, pending: [] }; }

export default BrowserFormController;
