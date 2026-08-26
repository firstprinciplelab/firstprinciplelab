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

class MailSnapshotManager {
  constructor(options = {}) {
    if (!options.studio) throw new TypeError('MailSnapshotManager requires a MailStudioManager.');
    this.studio = options.studio;
    this.root = path.resolve(options.root || this.studio.root || process.cwd());
    this.file = ensureInside(
      this.root,
      path.resolve(this.root, options.path || 'tests/Mail/__snapshots__/mail-studio.snap.json'),
      'mail snapshot file',
    );
  }

  async run(options = {}) {
    const names = options.mailables?.length
      ? options.mailables
      : (await this.studio.list({ refresh: options.refresh === true })).map((entry) => entry.name);
    const current = {};
    const failures = [];

    for (const name of names) {
      const storyRecords = options.stories?.length
        ? options.stories.map((story) => ({ story }))
        : (await this.studio.stories(name));
      const stories = storyRecords.length ? storyRecords.map((entry) => entry.story || entry.name || 'default') : ['default'];
      for (const story of stories) {
        const key = `${name}::${story}`;
        try {
          const rendered = await this.studio.renderNamed(name, { story, storyRequired: false });
          current[key] = snapshot(rendered);
        } catch (error) {
          failures.push({ key, error: { name: error.name, code: error.code || null, message: error.message } });
        }
      }
    }

    const previous = await this.read();
    const changes = compare(previous?.snapshots || {}, current);
    const update = options.update === true;
    const generated = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      snapshots: current,
      checksum: sha256(stableStringify(current, 0)),
    };

    if (update || !previous) {
      await atomicWrite(this.file, `${stableStringify(generated, 2)}\n`, { mode: 0o644 });
    }

    return {
      ok: failures.length === 0 && (update || !previous || changes.total === 0),
      path: path.relative(this.root, this.file).split(path.sep).join('/'),
      updated: update || !previous,
      count: Object.keys(current).length,
      changes,
      failures,
      checksum: generated.checksum,
    };
  }

  async read() {
    if (!await exists(this.file)) return null;
    const parsed = JSON.parse(await readFile(this.file, 'utf8'));
    return parsed && Number(parsed.schemaVersion) === 1 ? parsed : null;
  }
}

function snapshot(rendered) {
  const message = rendered.toMessage({ attachments: undefined });
  const selectedHeaders = {};
  for (const key of ['List-Unsubscribe', 'List-Unsubscribe-Post', 'X-Priority']) {
    const value = message.headers?.[key] ?? message.headers?.[key.toLowerCase()];
    if (value !== undefined) selectedHeaders[key] = value;
  }
  const value = {
    mailable: rendered.mailable,
    category: rendered.category,
    subject: rendered.subject,
    preheader: rendered.preheader,
    html: normalize(rendered.html),
    text: normalize(rendered.text),
    headers: selectedHeaders,
    attachmentMetadata: rendered.attachments.map((attachment) => ({
      filename: attachment?.filename || attachment?.name || null,
      contentType: attachment?.contentType || attachment?.type || null,
      inline: attachment?.inline === true,
    })),
  };
  return Object.freeze({ ...value, hash: sha256(stableStringify(value, 0)) });
}

function normalize(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\b(?:Date|Message-ID):[^\n]*\n/gi, '')
    .replace(/boundary=(?:"[^"]+"|[^;\s]+)/gi, 'boundary="[stable]"')
    .trim();
}

function compare(previous, current) {
  const added = [];
  const removed = [];
  const changed = [];
  for (const [key, value] of Object.entries(current)) {
    if (!Object.prototype.hasOwnProperty.call(previous, key)) added.push(key);
    else if (previous[key]?.hash !== value?.hash) changed.push(key);
  }
  for (const key of Object.keys(previous)) if (!Object.prototype.hasOwnProperty.call(current, key)) removed.push(key);
  return { total: added.length + removed.length + changed.length, added, removed, changed };
}

module.exports = MailSnapshotManager;
module.exports.MailSnapshotManager = MailSnapshotManager;
