'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const {
  atomicWrite,
  clone,
  ensureInside,
  exists,
  sha256,
  stableStringify,
} = require('../support');
const { MailStudioConfigurationError } = require('../errors/MailStudioError');

/**
 * Content-addressed mailable manifest manager.
 *
 * The manifest contains application-relative paths and source checksums only;
 * absolute deployment paths and application data never enter the artifact.
 */
class MailManifestManager {
  constructor(options = {}) {
    if (!options.registry) throw new TypeError('MailManifestManager requires a MailableRegistry.');
    this.registry = options.registry;
    this.storyLoader = options.storyLoader || null;
    this.root = path.resolve(options.root || this.registry.root || process.cwd());
    this.file = ensureInside(
      this.root,
      path.resolve(this.root, options.path || 'storage/framework/mail/manifest.json'),
      'mail manifest',
    );
    this.logger = options.logger || null;
    this.schemaVersion = 1;
  }

  async build(options = {}) {
    await this.registry.discover({
      refresh: options.refresh === true,
      failFast: options.failFast !== false,
    });

    const entries = [];
    for (const entry of this.registry.list()) {
      const storyCount = options.includeStories === false || !this.storyLoader
        ? undefined
        : (await this.storyLoader.list(entry.name)).length;
      entries.push(Object.freeze({
        name: entry.name,
        id: entry.id,
        category: entry.category,
        queued: entry.queued,
        source: entry.source,
        exportName: entry.exportName,
        checksum: entry.checksum,
        storyCount,
      }));
    }

    const body = {
      schemaVersion: this.schemaVersion,
      directory: path.relative(this.root, this.registry.directory).split(path.sep).join('/'),
      count: entries.length,
      entries,
    };
    const checksum = sha256(stableStringify(body, 0));
    const manifest = Object.freeze({
      ...body,
      generatedAt: new Date().toISOString(),
      checksum,
    });

    if (options.write !== false) {
      await atomicWrite(this.file, `${stableStringify(manifest, 2)}\n`, {
        mode: options.mode || 0o644,
        directoryMode: 0o755,
      });
    }

    return {
      ok: true,
      path: path.relative(this.root, this.file).split(path.sep).join('/'),
      manifest,
      written: options.write !== false,
    };
  }

  async read(options = {}) {
    if (!await exists(this.file)) {
      if (options.required === true) {
        throw new MailStudioConfigurationError(`Mail manifest does not exist: ${this.file}`, {
          code: 'MAIL_MANIFEST_MISSING',
        });
      }
      return null;
    }
    const bytes = await readFile(this.file);
    const maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 16 * 1024 * 1024;
    if (bytes.byteLength > maxBytes) {
      throw new MailStudioConfigurationError(`Mail manifest exceeds ${maxBytes} bytes.`, {
        code: 'MAIL_MANIFEST_TOO_LARGE',
      });
    }
    let parsed;
    try { parsed = JSON.parse(bytes.toString('utf8')); }
    catch (cause) {
      throw new MailStudioConfigurationError('Mail manifest is not valid JSON.', {
        code: 'MAIL_MANIFEST_INVALID',
        cause,
      });
    }
    if (Number(parsed?.schemaVersion) !== this.schemaVersion || !Array.isArray(parsed?.entries)) {
      throw new MailStudioConfigurationError('Mail manifest has an unsupported schema.', {
        code: 'MAIL_MANIFEST_SCHEMA_INVALID',
      });
    }
    const expected = sha256(stableStringify({
      schemaVersion: parsed.schemaVersion,
      directory: parsed.directory,
      count: parsed.count,
      entries: parsed.entries,
    }, 0));
    if (parsed.checksum !== expected) {
      throw new MailStudioConfigurationError('Mail manifest checksum does not match its contents.', {
        code: 'MAIL_MANIFEST_CHECKSUM_INVALID',
      });
    }
    return Object.freeze(clone(parsed));
  }

  async verify(options = {}) {
    const stored = await this.read({ required: options.required === true });
    if (!stored) return { ok: false, missing: true, path: path.relative(this.root, this.file).split(path.sep).join('/') };

    const currentResult = await this.build({
      write: false,
      refresh: options.refresh !== false,
      includeStories: options.includeStories !== false,
    });
    const current = currentResult.manifest;
    const storedByName = new Map(stored.entries.map((entry) => [entry.name, entry]));
    const currentByName = new Map(current.entries.map((entry) => [entry.name, entry]));
    const missing = [];
    const added = [];
    const changed = [];

    for (const [name, entry] of storedByName) {
      const candidate = currentByName.get(name);
      if (!candidate) missing.push(entry);
      else if (
        entry.checksum !== candidate.checksum
        || entry.source !== candidate.source
        || entry.exportName !== candidate.exportName
        || entry.category !== candidate.category
        || Boolean(entry.queued) !== Boolean(candidate.queued)
      ) changed.push({ name, stored: entry, current: candidate });
    }
    for (const [name, entry] of currentByName) if (!storedByName.has(name)) added.push(entry);

    const ok = !missing.length && !added.length && !changed.length;
    return {
      ok,
      path: path.relative(this.root, this.file).split(path.sep).join('/'),
      storedChecksum: stored.checksum,
      currentChecksum: current.checksum,
      missing,
      added,
      changed,
      stored,
      current,
    };
  }
}

module.exports = MailManifestManager;
module.exports.MailManifestManager = MailManifestManager;
