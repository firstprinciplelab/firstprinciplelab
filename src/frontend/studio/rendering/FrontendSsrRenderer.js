'use strict';

import { Buffer } from 'node:buffer';
import { frontendError, stableStringify } from '../support/index.js';

export class FrontendSsrRenderer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.view = options.view || null;
    this.maxHtmlBytes = Number(options.maxHtmlBytes || 4 * 1024 * 1024);
    this.timeoutMs = Number(options.timeoutMs || 15_000);
  }

  setView(view) { this.view = view; return this; }

  async render(subject, options = {}) {
    const selected = normalizeSubject(subject, options);
    const startedAt = performanceNow();
    const timeout = this.timeoutMs > 0 ? AbortSignal.timeout(this.timeoutMs) : null;
    const signal = combineSignals(options.signal, timeout);
    if (signal?.aborted) throw signal.reason;
    let html = '';
    let source = 'projection';

    if (selected.view) {
      const view = this.view || safeResolve(this.app, 'view');
      if (!view?.render) throw frontendError('RawNode View is required for Frontend Studio SSR rendering.', 'FRONTEND_VIEW_UNAVAILABLE');
      html = await view.render(selected.view, selected.data, { ...(options.render || {}), hydrate: options.hydrate === true, signal });
      source = 'rawnode-view';
    } else if (typeof selected.renderer === 'function') {
      html = await selected.renderer(selected.data, { signal, app: this.app });
      source = 'renderer';
    } else {
      html = projectionHtml(selected);
    }

    html = String(html ?? '');
    const bytes = Buffer.byteLength(html);
    if (bytes > this.maxHtmlBytes) throw frontendError(`Frontend SSR output exceeds ${this.maxHtmlBytes} bytes.`, 'FRONTEND_SSR_OUTPUT_TOO_LARGE', { bytes });
    return Object.freeze({
      ok: true,
      subject: selected.id,
      source,
      html,
      bytes,
      durationMs: Math.max(0, performanceNow() - startedAt),
      hydration: Object.freeze({ enabled: options.hydrate === true, strategy: options.strategy || 'none' }),
      data: options.includeData === true ? JSON.parse(stableStringify(selected.data)) : undefined,
    });
  }
}

function normalizeSubject(subject, options) {
  if (subject && typeof subject === 'object') return { id: subject.id || subject.name || 'frontend', view: subject.view || options.view || null, renderer: subject.renderer || null, data: { ...(subject.data || {}), ...(options.data || {}) } };
  return { id: String(subject || options.view || 'frontend'), view: options.view || (String(subject || '').includes('::') || String(subject || '').includes('.') ? String(subject) : null), renderer: options.renderer || null, data: { ...(options.data || {}) } };
}
function projectionHtml(subject) {
  const title = escapeHtml(subject.data?.title || subject.id);
  const payload = escapeHtml(stableStringify(subject.data || {}));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main id="app" data-rn-frontend-preview="${escapeHtml(subject.id)}"><h1>${title}</h1><pre>${payload}</pre></main></body></html>`;
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character])); }
function safeResolve(app, key) { try { return app?.resolve?.(key) || app?.container?.resolve?.(key) || null; } catch { return null; } }
function combineSignals(first, second) {
  if (!first) return second; if (!second) return first;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([first, second]);
  const controller = new AbortController();
  for (const signal of [first, second]) { if (signal.aborted) controller.abort(signal.reason); else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true }); }
  return controller.signal;
}
function performanceNow() { return globalThis.performance?.now?.() ?? Date.now(); }
export default FrontendSsrRenderer;
