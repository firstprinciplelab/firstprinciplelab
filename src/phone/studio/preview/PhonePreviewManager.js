'use strict';

import path from 'node:path';
import { PhonePreviewError, PhonePreviewLimitError } from '../errors/PhoneStudioError.js';
import { atomicWrite, ensureInside, kebab, redact, stableStringify } from '../support/index.js';

export class PhonePreviewManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.studio = options.studio || null;
    this.outputPath = options.outputPath || 'storage/framework/phone/previews';
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 10 * 1024 * 1024;
  }

  async create(definition, options = {}) {
    if (!this.studio) throw new PhonePreviewError('Phone Preview Manager requires a PhoneStudioManager.');
    const story = options.story || 'default';
    const rendered = await this.studio.renderNamed(definition, options);
    const lint = options.lint === false
      ? null
      : await this.studio.lintNamed(definition, { ...options, rendered });
    const slug = kebab(String(definition).replace(/Message$/, ''));
    const base = ensureInside(
      this.root,
      path.resolve(this.root, options.output || this.outputPath, slug, kebab(story)),
      'phone preview output',
    );
    const providerPayload = this.studio.projectProviderPayload(rendered, options);
    const previewText = rendered.category === 'verification' && options.includeSensitive !== true
      ? `[verification-message:${rendered.hash.slice(0, 16)}]`
      : rendered.text;
    const bodyBytes = Buffer.byteLength(rendered.text);
    if (bodyBytes > this.maxBytes) {
      throw new PhonePreviewLimitError('Phone preview exceeds the configured byte limit.', {
        details: { bytes: bodyBytes, limit: this.maxBytes },
      });
    }

    const files = {
      message: path.join(base, 'message.txt'),
      normalized: path.join(base, 'normalized.txt'),
      variables: path.join(base, 'variables.json'),
      segments: path.join(base, 'segments.json'),
      policy: path.join(base, 'policy.json'),
      provider: path.join(base, 'provider-payload.redacted.json'),
      report: path.join(base, 'report.json'),
    };
    const report = {
      ok: lint ? lint.ok : true,
      definition,
      story,
      category: rendered.category,
      channel: rendered.channel,
      hash: rendered.hash,
      bytes: bodyBytes,
      analysis: rendered.analysis,
      lint: lint?.toJSON?.() || lint,
      generatedAt: new Date().toISOString(),
    };

    await Promise.all([
      atomicWrite(files.message, `${previewText}\n`, { root: this.root, mode: 0o600 }),
      atomicWrite(files.normalized, `${previewText}\n`, { root: this.root, mode: 0o600 }),
      atomicWrite(files.variables, `${stableStringify(rendered.redactedData, 2)}\n`, { root: this.root, mode: 0o600 }),
      atomicWrite(files.segments, `${stableStringify(rendered.analysis, 2)}\n`, { root: this.root, mode: 0o600 }),
      atomicWrite(files.policy, `${stableStringify({
        policy: rendered.policy?.toJSON?.() || rendered.policy,
        result: rendered.policyResult,
      }, 2)}\n`, { root: this.root, mode: 0o600 }),
      atomicWrite(files.provider, `${stableStringify(redact(providerPayload), 2)}\n`, { root: this.root, mode: 0o600 }),
      atomicWrite(files.report, `${stableStringify(report, 2)}\n`, { root: this.root, mode: 0o600 }),
    ]);

    return {
      ok: report.ok,
      definition,
      story,
      directory: relative(this.root, base),
      files: Object.fromEntries(Object.entries(files).map(([key, file]) => [key, relative(this.root, file)])),
      report,
    };
  }
}

function relative(root, file) { return path.relative(root, file).split(path.sep).join('/'); }
export default PhonePreviewManager;
