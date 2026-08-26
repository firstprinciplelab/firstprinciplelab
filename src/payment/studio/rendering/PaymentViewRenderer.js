'use strict';

import path from 'node:path';
import { performance } from 'node:perf_hooks';
import ReceiptDefinition from '../contracts/ReceiptDefinition.js';
import PaymentRenderResult from './PaymentRenderResult.js';
import PaymentTextRenderer from './PaymentTextRenderer.js';
import PaymentVariableValidator from '../validation/PaymentVariableValidator.js';
import { PaymentStudioConfigurationError } from '../errors/PaymentStudioError.js';
import { clone, deepMerge, ensureInside, fileExists, safeResolve } from '../support/index.js';

export class PaymentViewRenderer {
  constructor(options = {}) { this.app = options.app || null; this.root = path.resolve(options.root || process.cwd()); this.view = options.view || null; this.viewsPath = ensureInside(this.root, path.resolve(this.root, options.viewsPath || 'resources/views/payment'), 'payment views path'); this.namespace = options.namespace || 'payment'; this.textRenderer = options.textRenderer || new PaymentTextRenderer(); this.variables = options.variables || new PaymentVariableValidator(options.variableOptions || {}); this.strict = options.strict !== false; this.maxRenderMs = options.maxRenderMs || 10_000; this.registeredNamespace = false; }
  setView(view) { this.view = view; this.registeredNamespace = false; return this; }
  prepareView() { this.view ||= safeResolve(this.app, 'view'); if (!this.view) throw new PaymentStudioConfigurationError('RawNode View is required for payment rendering.', { code: 'PAYMENT_VIEW_UNAVAILABLE' }); if (!this.registeredNamespace && typeof this.view.namespace === 'function') { this.view.namespace(this.namespace, this.viewsPath); this.registeredNamespace = true; } return this.view; }
  async render(receiptInput, definitionInput = null, options = {}) {
    const started = performance.now(); const view = this.prepareView(); const receipt = receiptInput?.snapshot || receiptInput; const definition = definitionInput || new ReceiptDefinition(receipt, options.context || {}); const views = normalizeViews(await value(definition, 'views', {}), definition); const contract = await value(definition, 'variables', {}); const base = deepMerge({}, { receipt: receipt?.toJSON?.() || clone(receipt), payment: receipt?.toJSON?.() || clone(receipt), display: receipt?.totals?.display || {}, merchant: receipt?.merchant || {}, customer: receipt?.customer || {}, method: receipt?.paymentMethod || {}, timeline: receipt?.timeline || [], items: receipt?.lineItems || [] }, options.data || {});
    const validated = await this.variables.validate(base, contract, { throw: this.strict, unknown: options.unknown || 'allow' });
    const renderOptions = { target: 'ssr', hydrate: false, theme: options.theme || await value(definition, 'theme', null), tenant: options.tenant || await value(definition, 'tenant', null), locale: options.locale || await value(definition, 'locale', receipt?.locale || 'en') };
    const html = views.html ? await withTimeout(view.render(views.html, validated.data, renderOptions), this.maxRenderMs) : fallbackHtml(receipt);
    let markdown = ''; let markdownMeta = {};
    if (views.markdown) { try { const compiled = await withTimeout(view.compileMarkdown(await markdownPath(this.root, this.viewsPath, views.markdown, this.namespace), validated.data, renderOptions), this.maxRenderMs); markdown = compiled.markdown || ''; markdownMeta = compiled.meta || {}; } catch (error) { if (this.strict && options.markdownRequired) throw error; } }
    let text = ''; if (views.text) { try { text = await withTimeout(view.render(views.text, validated.data, renderOptions), this.maxRenderMs); } catch (error) { if (this.strict && options.textRequired) throw error; } } if (!text) text = this.textRenderer.render(html);
    let title = ''; if (views.title) { try { title = (await withTimeout(view.render(views.title, validated.data, renderOptions), this.maxRenderMs)).trim(); } catch {} } if (!title) title = markdownMeta.title || `Receipt ${receipt?.number || ''}`.trim();
    return new PaymentRenderResult({ definition: definition.name?.() || definition.constructor.name, receipt, story: options.story || null, title, html, text, markdown, variables: validated.data, redactedVariables: validated.redactedData, meta: { locale: renderOptions.locale, theme: renderOptions.theme, tenant: renderOptions.tenant, markdown: markdownMeta }, views, durationMs: performance.now() - started });
  }
}
async function value(target, method, fallback) { return typeof target?.[method] === 'function' ? await target[method]() : fallback; }
function normalizeViews(views, definition) { const fallback = new ReceiptDefinition(null, definition?.context || {}).views(); return { ...fallback, ...(views || {}) }; }
async function markdownPath(root, viewsPath, name, namespace) { if (path.isAbsolute(name)) return name; const prefix = `${namespace}::`; let relative = String(name).startsWith(prefix) ? String(name).slice(prefix.length) : String(name); relative = relative.replace(/\./g, '/'); if (!/\.(?:md|markdown)$/i.test(relative)) relative += '.md'; return ensureInside(viewsPath, path.join(viewsPath, relative), 'payment markdown view'); }
function fallbackHtml(receipt) { const number = receipt?.number || ''; const total = receipt?.totals?.display?.total || `${receipt?.currency || ''} ${receipt?.amount || 0}`; return `<!doctype html><html><body><main><h1>Payment receipt</h1><p>Receipt ${escapeHtml(number)}</p><p>Total: ${escapeHtml(total)}</p><p>Status: ${escapeHtml(receipt?.status || 'unknown')}</p></main></body></html>`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char])); }
async function withTimeout(promise, timeoutMs) {
  if (!timeoutMs) return await promise;
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(
          new Error(`Payment rendering exceeded ${timeoutMs}ms.`),
          { code: 'PAYMENT_RENDER_TIMEOUT' },
        )), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export default PaymentViewRenderer;
