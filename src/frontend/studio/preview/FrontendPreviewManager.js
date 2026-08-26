'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { redact, sha256, stableStringify } from '../support/index.js';

export class FrontendPreviewManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.renderer = options.renderer;
    this.storyLoader = options.storyLoader || null;
    this.manifest = options.manifest || null;
    this.directory = path.resolve(this.root, options.directory || 'storage/framework/frontend/previews');
  }
  async preview(subject, options = {}) {
    const storyName = options.story || 'default';
    const story = this.storyLoader ? await this.storyLoader.load(subject, storyName).catch(() => null) : null;
    const data = { ...(story?.data || story || {}), ...(options.data || {}) };
    const rendered = await this.renderer.render(subject, { ...options, data, view: options.view || story?.view || null, includeData: false });
    const manifest = options.includeManifest === false ? null : await this.manifest?.load?.().catch(() => null);
    const report = Object.freeze({
      ok: true,
      subject: String(subject),
      story: storyName,
      rendered: { source: rendered.source, bytes: rendered.bytes, durationMs: rendered.durationMs, hydration: rendered.hydration },
      manifest: manifest ? { schemaVersion: manifest.schemaVersion, buildId: manifest.buildId, validation: manifest.validation } : null,
      variables: redact(data),
    });
    const directory = path.join(this.directory, safe(subject), safe(storyName));
    await mkdir(directory, { recursive: true });
    const files = {
      'preview.html': rendered.html,
      'story.json': `${stableStringify(redact(data), 2)}\n`,
      'report.json': `${stableStringify(report, 2)}\n`,
      'integrity.json': `${stableStringify({ algorithm: 'sha256', html: sha256(rendered.html), report: sha256(stableStringify(report)) }, 2)}\n`,
    };
    for (const [name, content] of Object.entries(files)) await writeFile(path.join(directory, name), content);
    return Object.freeze({ ...report, directory: relative(this.root, directory), files: Object.keys(files).map((name) => `${relative(this.root, directory)}/${name}`) });
  }
}
function safe(value) { return String(value || 'preview').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'preview'; }
function relative(root, file) { return path.relative(root, file).split(path.sep).join('/'); }
export default FrontendPreviewManager;
