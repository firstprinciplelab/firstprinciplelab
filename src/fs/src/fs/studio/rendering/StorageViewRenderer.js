'use strict';

import path from 'node:path';
import StorageMarkdownRenderer from './StorageMarkdownRenderer.js';
import StorageRenderResult from './StorageRenderResult.js';
import { clone, redact } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageViewRenderer {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.viewsPath = options.viewsPath || 'resources/views/storage';
    this.viewResolver = options.viewResolver || (() => options.view || null);
    this.namespace = options.namespace || 'storage';
    this.registered = false;
    this.markdownRenderer = options.markdownRenderer || new StorageMarkdownRenderer({ viewResolver: this.viewResolver });
  }

  view() {
    const view = this.viewResolver();
    if (!view) throw new StorageStudioConfigurationError('RawNode View is required for Storage Studio rendering.');
    if (!this.registered && typeof view.namespace === 'function') {
      view.namespace(this.namespace, path.join(this.root, this.viewsPath));
      this.registered = true;
    }
    return view;
  }

  project(asset = {}, options = {}) {
    const metadata = asset.metadata || asset.customMeta || asset;
    return redact({
      id: asset.id || metadata.assetId || null,
      uri: asset.uri || metadata.uri || null,
      filename: metadata.filename || asset.filename || null,
      contentType: metadata.contentType || asset.contentType || null,
      size: metadata.bytes ?? asset.size ?? null,
      sha256: metadata.sha256 || metadata.hashes?.sha256 || asset.hashes?.sha256 || null,
      integrity: metadata.integrity || asset.integrity || null,
      visibility: metadata.visibility || asset.visibility || 'private',
      tags: metadata.tags || asset.tags || [],
      tenantId: options.includeTenant === true ? (metadata.tenantId || asset.tenantId || null) : undefined,
      variants: metadata.variants || asset.variants || [],
      createdAt: metadata.createdAt || asset.createdAt || null,
      updatedAt: metadata.updatedAt || asset.updatedAt || null,
      description: metadata.description || null,
    });
  }

  async render(viewName, asset = {}, options = {}) {
    const view = this.view();
    const name = String(viewName).includes('::') ? viewName : `${this.namespace}::${viewName}`;
    const data = { asset: this.project(asset, options), ...(clone(options.data || {}, { circular: 'throw' })) };
    const html = await view.render(name, data, { ...(options.render || {}), target: 'ssr', hydrate: false });
    return new StorageRenderResult({ view: name, html: typeof html === 'string' ? html : String(html ?? ''), data, meta: options.meta });
  }

  async markdown(viewName, data = {}, options = {}) {
    const name = String(viewName).includes('::') ? viewName : `${this.namespace}::${viewName}`;
    const result = await this.markdownRenderer.render(name, clone(data, { circular: 'throw' }), options);
    return new StorageRenderResult({ view: name, markdown: result?.markdown || null, html: result?.html || String(result || ''), text: result?.text || null, data, meta: result?.meta || {} });
  }
}

export default StorageViewRenderer;
