'use strict';

import path from 'node:path';

import {
  hmacSha256,
  readJson,
  rootOf,
  stableStringify,
  writeAtomic,
} from '../support/index.js';
import UdpStudioManifestValidator from './UdpStudioManifestValidator.js';

export class UdpStudioManifestManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.path = path.resolve(
      this.root,
      options.path
      || 'storage/framework/udp-studio/manifests/udp-studio.json',
    );
    this.compiler = options.compiler;
    this.validator = options.validator || new UdpStudioManifestValidator();
    this.last = null;
  }

  async build(context = {}) {
    if (!this.compiler?.compile) {
      throw new TypeError('UDP Studio manifest compiler is unavailable.');
    }
    this.last = await this.compiler.compile(context);
    return this.last;
  }

  async write(context = {}, options = {}) {
    const manifest = options.manifest || await this.build(context);
    const unsigned = { ...manifest };
    delete unsigned.signature;
    const output = options.signingKey
      ? {
          ...unsigned,
          signature: hmacSha256(
            options.signingKey,
            stableStringify(unsigned),
          ),
        }
      : unsigned;

    await writeAtomic(
      path.resolve(this.root, options.path || this.path),
      `${JSON.stringify(output, null, 2)}\n`,
      { mode: 0o600 },
    );

    this.last = output;
    return output;
  }

  async read(file = this.path) {
    return readJson(path.resolve(this.root, file), null);
  }

  async verify(options = {}) {
    const file = path.resolve(this.root, options.path || this.path);
    const manifest = options.manifest || await this.read(file);
    const required = options.required === true;

    if (!manifest) {
      return required
        ? {
            ok: false,
            missing: true,
            required: true,
            path: file,
            issues: [{
              code: 'UDP_MANIFEST_MISSING',
              severity: 'error',
              message: `Required UDP manifest [${file}] is missing.`,
            }],
          }
        : {
            ok: true,
            missing: true,
            required: false,
            path: file,
            issues: [],
          };
    }

    const current = options.current
      || options.expected
      || (options.compareCurrent
        ? await this.build(options.context || {})
        : null);

    return {
      ...this.validator.validate(manifest, {
        current,
        signature: manifest.signature,
        key: options.signingKey,
        requireSignature: options.requireSignature === true,
      }),
      missing: false,
      required,
      path: file,
    };
  }

  async diff(options = {}) {
    const stored = options.manifest || await this.read(options.path || this.path);
    const current = options.current || await this.build(options.context || {});
    if (!stored) {
      return {
        ok: false,
        missing: true,
        before: null,
        after: current.buildId,
        changed: true,
      };
    }
    return {
      ok: stored.buildId === current.buildId,
      missing: false,
      before: stored.buildId || null,
      after: current.buildId || null,
      changed: stored.buildId !== current.buildId,
      definitionCounts: {
        before: stored.contracts?.definitions?.length || 0,
        after: current.contracts?.definitions?.length || 0,
      },
      routeCounts: {
        before: stored.serverGraph?.routes?.length || 0,
        after: current.serverGraph?.routes?.length || 0,
      },
    };
  }

  snapshot() {
    return this.last;
  }
}

export default UdpStudioManifestManager;
