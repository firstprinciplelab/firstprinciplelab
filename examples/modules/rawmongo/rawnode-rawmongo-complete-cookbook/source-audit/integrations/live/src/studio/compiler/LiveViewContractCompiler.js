'use strict';

import path from 'node:path';
import { exists, freeze, rootOf } from '../support/index.js';

function candidates(root, view, format) {
  const normalized = String(view || '').replace(/^live\./, '').replaceAll('.', '/');
  if (format === 'markdown' || normalized.endsWith('.md')) {
    const clean = normalized.replace(/\.md$/, '');
    return [path.resolve(root, 'resources/views/live', `${clean}.md`), path.resolve(root, 'resources/views', `${clean}.md`)];
  }
  return [
    path.resolve(root, 'resources/views/live', `${normalized}.rnv`),
    path.resolve(root, 'resources/views', `${normalized}.rnv`),
  ];
}

export class LiveViewContractCompiler {
  constructor({ app = null, root = null } = {}) { this.root = rootOf(app, root || process.cwd()); }
  async compile(definition) {
    const paths = candidates(this.root, definition.view, definition.viewFormat);
    let resolved = null;
    for (const candidate of paths) if (await exists(candidate)) { resolved = candidate; break; }
    return freeze({
      view: definition.view,
      format: definition.viewFormat,
      exists: Boolean(resolved),
      path: resolved ? path.relative(this.root, resolved).replaceAll(path.sep, '/') : null,
      candidates: paths.map((candidate) => path.relative(this.root, candidate).replaceAll(path.sep, '/')),
      errors: resolved ? [] : [{ code: 'view_missing', view: definition.view }],
    });
  }
}
export default LiveViewContractCompiler;
