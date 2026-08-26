'use strict';

import path from 'node:path';
import { atomicWrite, clone, ensureInside, kebab, redact, safeError } from '../support/index.js';

export class StoragePreviewManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = options.directory || 'storage/framework/storage/previews';
    this.registry = options.registry;
    this.stories = options.stories;
    this.assetValidator = options.assetValidator;
    this.contentValidator = options.contentValidator;
    this.mediaInspector = options.mediaInspector;
    this.variantPlanner = options.variantPlanner;
    this.renderer = options.renderer || null;
    this.events = options.events || null;
  }

  async preview(definitionName, options = {}) {
    await this.registry?.discover?.();
    let story = null;
    if (options.story) {
      const loaded = await this.stories.load(definitionName, options.story);
      story = loaded.default || loaded.scenario || loaded;
    }
    const mergedData = { ...(story?.data || {}), ...(options.data || {}) };
    const instance = this.registry.instantiate(definitionName, mergedData, options.context || {});
    const definition = instance.describe ? instance.describe() : instance;
    const filename = options.filename || story?.filename || mergedData.filename || definition.path || `${definition.id}.bin`;
    const contentType = options.contentType || story?.contentType || mergedData.contentType || 'application/octet-stream';
    const content = options.content ?? story?.content ?? mergedData.content ?? Buffer.alloc(0);
    const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content instanceof Uint8Array ? content : String(content));
    const media = this.mediaInspector.inspectBuffer(buffer.subarray(0, Math.min(buffer.length, 256 * 1024)), { filename, declaredContentType: contentType });
    const definitionReport = this.assetValidator.validate(definition, { data: mergedData });
    const contentReport = this.contentValidator.validate({ filename, bytes: buffer.length, declaredContentType: contentType, detectedContentType: media.contentType, detected: media }, definition.policy || {});
    const variants = this.variantPlanner.plan(definition, { contentType: media.contentType });
    const report = {
      ok: definitionReport.ok && contentReport.ok,
      definition: definition.name,
      story: options.story || null,
      filename,
      bytes: buffer.length,
      contentType: media.contentType,
      declaredContentType: contentType,
      media,
      variants,
      definitionReport: definitionReport.toJSON(),
      contentReport: contentReport.toJSON(),
      data: redact(mergedData),
    };
    let rendered = null;
    if (this.renderer && (definition.view || options.view)) {
      try { rendered = await this.renderer.render(options.view || definition.view, { ...definition, metadata: { ...definition.metadata, filename, bytes: buffer.length, contentType: media.contentType, media } }, { data: mergedData }); }
      catch (error) { report.renderError = safeError(error); report.ok = false; }
    }
    const artifacts = options.write !== false
      ? await this.writeArtifacts(definition, options.story || 'default', report, rendered)
      : { written: false, directory: null, files: [] };
    await this.events?.dispatch?.('storage:previewed', { definition: definition.name, story: options.story || null, ok: report.ok }).catch?.(() => {});
    return { ...report, rendered: rendered?.toJSON?.() || rendered, artifacts: { written: options.write !== false, ...artifacts } };
  }

  async writeArtifacts(definition, story, report, rendered) {
    const directory = ensureInside(this.root, path.join(this.root, this.directory, kebab(definition.name), kebab(story)), 'storage preview directory');
    const files = {
      'definition.json': `${JSON.stringify(definition, null, 2)}\n`,
      'report.json': `${JSON.stringify(report, null, 2)}\n`,
      'provider-payload.redacted.json': `${JSON.stringify({ disk: definition.disk, path: definition.path, visibility: definition.visibility, contentType: report.contentType, bytes: report.bytes, metadata: redact(definition.metadata) }, null, 2)}\n`,
    };
    if (rendered?.html) files['preview.html'] = rendered.html;
    if (rendered?.text) files['preview.txt'] = rendered.text;
    for (const [name, content] of Object.entries(files)) await atomicWrite(path.join(directory, name), content, { root: this.root, mode: 0o600 });
    return { directory: path.relative(this.root, directory).split(path.sep).join('/'), files: Object.keys(files) };
  }
}

export default StoragePreviewManager;
