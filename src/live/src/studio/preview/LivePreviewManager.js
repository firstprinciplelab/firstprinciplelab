'use strict';

import path from 'node:path';
import { atomicWrite, redact, resolveService, rootOf, stableJson } from '../support/index.js';

export class LivePreviewManager {
  constructor({ app = null, root = null, registry, stories, path: previewPath = 'storage/framework/live/previews' } = {}) {
    this.app = app; this.root = rootOf(app, root || process.cwd()); this.registry = registry; this.stories = stories; this.path = previewPath;
  }

  async render(component, storyName = 'default', options = {}) {
    const definition = this.registry.get(component);
    const story = await this.stories.get(definition.id, storyName).catch(() => null);
    const variables = definition.variables.validate({ ...(story?.props || {}), ...(options.variables || {}) }, { redact: false });
    const live = resolveService(this.app, ['live.runtime', 'live'], null);
    const view = resolveService(this.app, ['view', 'view.engine', 'rawnode.view'], null);
    let html = '';
    let state = story?.state || {};
    if (typeof live?.renderComponent === 'function') {
      const result = await live.renderComponent(definition.key, { props: story?.props || {}, state, context: story?.context || {} });
      html = result?.html || result?.content || String(result || '');
      state = result?.state || state;
    } else if (definition.viewFormat === 'markdown' && typeof view?.compileMarkdown === 'function') {
      const result = await view.compileMarkdown(definition.view, variables.value);
      html = result?.html || '';
    } else if (typeof view?.render === 'function') {
      html = await view.render(definition.view, { ...variables.value, ...state });
    } else {
      html = `<section data-live-component="${definition.key}"><h1>${definition.name}</h1><pre>${stableJson(redact(state), 2)}</pre></section>`;
    }
    return { ok: variables.ok, definition: definition.toJSON(), story: story?.toJSON() || null, html: String(html), state: redact(state), variables: variables.value, errors: variables.errors };
  }

  async write(component, storyName = 'default', options = {}) {
    const result = await this.render(component, storyName, options);
    const base = path.resolve(this.root, this.path, result.definition.id, storyName);
    await atomicWrite(path.join(base, 'preview.html'), result.html);
    await atomicWrite(path.join(base, 'state.json'), `${stableJson(result.state, 2)}\n`);
    await atomicWrite(path.join(base, 'variables.json'), `${stableJson(redact(result.variables), 2)}\n`);
    await atomicWrite(path.join(base, 'report.json'), `${stableJson({ ok: result.ok, definition: result.definition.id, story: storyName, errors: result.errors }, 2)}\n`);
    return { ...result, path: path.relative(this.root, base).replaceAll(path.sep, '/') };
  }
}
export default LivePreviewManager;
