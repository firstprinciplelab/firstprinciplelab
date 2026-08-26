'use strict';
import path from 'node:path';
import { SdspaPageDescriptor } from '../../contracts/SdspaPageDescriptor.js';
import { SdspaLayoutDescriptor } from '../../contracts/SdspaLayoutDescriptor.js';
import { atomicWrite, deepFreeze, redact, rootOf, stableJson } from '../support/index.js';
export class SdspaPreviewManager {
  constructor(options = {}) { this.app = options.app || null; this.root = rootOf(this.app, options.root || process.cwd()); this.registry = options.registry; this.stories = options.stories; this.view = options.view || null; this.directory = String(options.directory || 'storage/framework/sdspa/previews'); this.maxHtmlBytes = Number(options.maxHtmlBytes || 4 * 1024 * 1024); }
  setView(view) { this.view = view; return this; }
  async render(subject, storyName = 'default', options = {}) {
    const record = this.registry.require(subject, 'page'); const page = record.definition;
    const story = await this.stories.get(page.id, storyName).catch(() => null);
    const supplied = { ...(story?.variables || {}), ...(options.variables || {}) };
    const dynamic = await page.resolveData({ app: this.app, request: options.request || null, params: options.params || {}, signal: options.signal || null, story });
    const validation = page.variables.validate({ ...dynamic, ...supplied }, { unknown: options.unknown || 'ignore' });
    const data = validation.values;
    const view = this.view || (() => { try { return this.app?.resolve?.('view'); } catch { return null; } })();
    const adapter = (() => { try { return this.app?.resolve?.('sdspa.view'); } catch { return null; } })();
    const renderData = { ...data, page: page.toJSON(), sdspa: true, story: story?.toJSON() || null };
    let rendered;

    if (adapter?.renderResult) {
      rendered = await adapter.renderResult(page.view, renderData, {
        app: this.app,
        format: page.format,
        layout: false,
      });
    } else if ((page.format === 'markdown' || page.format === 'docs') && view?.compileMarkdown) {
      const compiled = await view.compileMarkdown(page.view, renderData, { components: true });
      rendered = {
        html: String(compiled?.html || ''),
        title: compiled?.title || compiled?.meta?.title || null,
        metadata: { viewFormat: page.format },
      };
    } else if (view?.render) {
      rendered = { html: await view.render(page.view, renderData) };
    } else {
      rendered = { html: `<article data-sdspa-page="${page.id}"><h1>${escapeHtml(data.title || page.name)}</h1><div>${escapeHtml(data.content || '')}</div></article>` };
    }

    const html = String(rendered?.html || '');
    if (Buffer.byteLength(html) > this.maxHtmlBytes) throw Object.assign(new Error(`SDSPA preview exceeds ${this.maxHtmlBytes} bytes.`), { code: 'SDSPA_PREVIEW_TOO_LARGE' });
    const title = await page.resolveTitle({ data, story, app: this.app }) || rendered?.title || null;
    const head = { ...(rendered?.head || {}), ...(await page.resolveHead({ data, story, app: this.app }) || {}) };
    const layout = page.layout === false ? false : new SdspaLayoutDescriptor({ id: page.layout, target: page.layoutTarget, pageTarget: page.target });
    const descriptor = new SdspaPageDescriptor({ id: page.id, url: story?.url || page.path, status: Number(story?.expected?.status || 200), target: page.target, layoutTarget: page.layoutTarget, layout, title, titleStrategy: page.titleStrategy, view: page.view, format: page.format, html, head, regions: rendered?.regions || page.regions, assets: rendered?.assets || [], modules: rendered?.modules || page.modules, state: story?.state || {}, morph: page.morph, preserveScroll: page.preserveScroll, cache: page.cache, prefetch: page.prefetch, hydration: page.hydration, transition: page.transition, focus: page.focus, scroll: page.scroll, shellMode: page.shellMode, security: page.security, metadata: { ...(rendered?.metadata || {}), studioPreview: true, story: storyName, viewFormat: page.format } });
    return deepFreeze({ ok: validation.ok, subject: page.id, story: story?.toJSON() || { subject: page.id, name: storyName }, variables: validation.redacted, validation, html, descriptor: descriptor.toJSON({ includeHtml: true }) });
  }
  async write(subject, story = 'default', options = {}) { const result = await this.render(subject, story, options); const directory = path.resolve(this.root, this.directory, subject.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase(), story.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()); await atomicWrite(path.join(directory, 'preview.html'), result.html); await atomicWrite(path.join(directory, 'descriptor.json'), `${stableJson(result.descriptor, 2)}\n`); await atomicWrite(path.join(directory, 'variables.json'), `${stableJson(result.variables, 2)}\n`); await atomicWrite(path.join(directory, 'report.json'), `${stableJson(redact(result), 2)}\n`); return deepFreeze({ ok: result.ok, subject, story, directory: path.relative(this.root, directory).replaceAll('\\', '/'), files: ['preview.html', 'descriptor.json', 'variables.json', 'report.json'] }); }
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]); }
export default SdspaPreviewManager;
