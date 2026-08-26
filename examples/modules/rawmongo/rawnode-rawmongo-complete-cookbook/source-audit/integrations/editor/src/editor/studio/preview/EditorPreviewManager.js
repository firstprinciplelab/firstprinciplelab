'use strict';

import path from 'node:path';
import { atomicWrite, kebab, redact, stableStringify } from '../support/index.js';

export class EditorPreviewManager {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.directory = path.resolve(this.root, options.directory || 'storage/framework/editor/previews'); this.renderer = options.renderer; }
  async create(definition, options = {}) {
    const rendered = await this.renderer.render(definition, options);
    const described = definition.describe?.() || definition;
    const story = options.story || 'default';
    const directory = path.join(this.directory, kebab(described.id || described.className), kebab(story));
    const artifacts = {
      'document.json': `${stableStringify(rendered.document, 2)}\n`,
      'manifest.json': `${stableStringify(rendered.manifest, 2)}\n`,
      'variables.json': `${stableStringify(redact(rendered.variables), 2)}\n`,
      'report.json': `${stableStringify(rendered.report, 2)}\n`,
    };
    for (const [format, content] of Object.entries(rendered.formats || {})) {
      const extension = format === 'html' || format === 'page' ? 'html' : format === 'markdown' ? 'md' : format === 'text' ? 'txt' : format === 'json' ? 'json' : format;
      artifacts[`preview.${extension}`] = typeof content === 'string' ? content : `${stableStringify(content, 2)}\n`;
    }
    if (options.write !== false) for (const [name, content] of Object.entries(artifacts)) await atomicWrite(path.join(directory, name), content, { mode: 0o600 });
    return { ok: rendered.ok, definition: described.id, story, directory: path.relative(this.root, directory).split(path.sep).join('/'), artifacts: Object.keys(artifacts), rendered: rendered.toJSON() };
  }
}
export default EditorPreviewManager;
