'use strict';

export class LiveViewDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'live:views:doctor';
    this.description = 'Diagnose RawNode Live RNV, Markdown, and docs-oriented view integration.';
  }

  async handle() {
    const renderer = safeResolve(this.app, 'live.views');
    const registry = safeResolve(this.app, 'live.viewFormats');
    const view = safeResolve(this.app, 'view');
    const live = safeResolve(this.app, 'live');
    const health = renderer?.health?.() || null;
    const manifest = renderer?.manifest?.() || null;

    const result = {
      ok: true,
      bindings: {
        live: !!live,
        view: !!view,
        renderer: !!renderer,
        registry: !!registry,
      },
      viewApis: {
        render: typeof view?.render === 'function',
        compileMarkdown: typeof view?.compileMarkdown === 'function',
        renderMarkdown: typeof view?.renderMarkdown === 'function',
        renderDocs: typeof view?.renderDocs === 'function',
        renderComponent: typeof view?.renderComponent === 'function',
      },
      formats: registry?.list?.() || [],
      health,
      manifest,
      policies: {
        canonicalMarkdownExtension: '.md',
        markdownAliasExtension: null,
        mkSupported: false,
        markdownAuthority: 'RawNode View',
        transportAuthority: 'RawSocketClient',
      },
      warnings: [],
    };

    if (!result.bindings.live) result.warnings.push('The canonical RawNode Live runtime is not bound.');
    if (!result.bindings.view) result.warnings.push('RawNode View is not bound; Live views cannot render.');
    if (!result.bindings.renderer) result.warnings.push('live.views is not bound. Register the upgraded LiveServiceProvider.');
    if (!result.bindings.registry) result.warnings.push('live.viewFormats is not bound.');
    if (!result.viewApis.render) result.warnings.push('RawNode View.render() is unavailable; RNV Live views cannot render.');
    if (!result.viewApis.compileMarkdown) result.warnings.push('RawNode View.compileMarkdown() is unavailable; Markdown Live views cannot render.');
    if (!result.viewApis.renderDocs) result.warnings.push('RawNode View.renderDocs() is unavailable; docs-oriented Live views cannot render.');
    if (health && health.ok === false) result.warnings.push('The Live view renderer health check is not ready.');

    result.ok = result.warnings.length === 0;
    return result;
  }
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? null; }
  catch { return null; }
}

export default LiveViewDoctorCommand;
