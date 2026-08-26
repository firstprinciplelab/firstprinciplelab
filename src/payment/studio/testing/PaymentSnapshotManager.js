'use strict';

import path from 'node:path';
import { atomicWrite, ensureInside, fileExists, readJsonFile, stableNormalize, stableStringify } from '../support/index.js';

export class PaymentSnapshotManager {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.directory = ensureInside(this.root, path.resolve(this.root, options.directory || 'tests/Payment/__snapshots__'), 'payment snapshot path'); this.studio = options.studio || null; }
  async test(options = {}) { const definitions = options.definitions?.length ? options.definitions : (await this.studio.list()).map((entry) => entry.name); const results = []; for (const definition of definitions) { const stories = options.stories?.length ? options.stories : (await this.studio.stories(definition)).map((entry) => entry.story); for (const story of stories.length ? stories : ['default']) { const rendered = await this.studio.renderNamed(definition, { story }); const actual = normalize({ title: rendered.title, html: rendered.html, text: rendered.text, markdown: rendered.markdown, receipt: rendered.receipt?.toJSON?.() || rendered.receipt }); const file = this.fileFor(definition, story); const exists = await fileExists(file); const expected = exists ? await readJsonFile(file) : null; const match = exists && stableStringify(expected) === stableStringify(actual); if (options.update === true || !exists) await atomicWrite(file, `${JSON.stringify(actual, null, 2)}
`, { mode: 0o600 }); results.push({ definition, story, file: path.relative(this.root, file), existed: exists, match: options.update === true ? true : match, updated: options.update === true || !exists }); } } return { ok: results.every((item) => item.match || item.updated), count: results.length, results }; }
  fileFor(definition, story) { const safe = `${String(definition).replace(/[^A-Za-z0-9._-]/g,'_')}.${String(story).replace(/[^A-Za-z0-9._-]/g,'_')}.snap.json`; return ensureInside(this.directory, path.join(this.directory, safe), 'payment snapshot file'); }
}
function normalize(value) { const normalized = stableNormalize(value); scrub(normalized); return normalized; }
function scrub(value) { if (!value || typeof value !== 'object') return; for (const [key, item] of Object.entries(value)) { if (/(?:createdAt|paidAt|signedAt|timestamp|eventId|operationId|providerReference|digest)$/i.test(key)) value[key] = `[${key}]`; else scrub(item); } }
export default PaymentSnapshotManager;
