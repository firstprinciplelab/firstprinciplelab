'use strict';

import path from 'node:path';

import {
  readJson,
  resolveInside,
  stableStringify,
  writeAtomic,
} from '../support/index.js';

import ViewStudioManifestValidator
  from './ViewStudioManifestValidator.js';

export class ViewStudioManifestManager {
  constructor(options = {}) {
    this.root =
      path.resolve(
        options.root
        || process.cwd(),
      );

    this.path =
      resolveInside(
        this.root,
        options.path
        || 'storage/framework/view-studio/manifests/view-studio.json',
        'View Studio manifest path',
      );

    this.compiler =
      options.compiler;

    this.validator =
      options.validator
      || new ViewStudioManifestValidator(
        options,
      );
  }

  async build(context = {}) {
    if (!this.compiler) {
      throw new Error(
        'View Studio manifest compiler is unavailable.',
      );
    }

    return this.compiler.compile(
      context,
    );
  }

  async write(manifest) {
    const validation =
      this.validator.validate(
        manifest,
      );

    if (!validation.ok) {
      const error =
        new Error(
          'View Studio manifest validation failed.',
        );

      error.issues =
        validation.issues;

      throw error;
    }

    await writeAtomic(
      this.path,
      `${stableStringify(manifest, 2)}\n`,
      {
        mode: 0o600,
      },
    );

    return {
      ok: true,
      path:
        this.path,
      buildId:
        manifest.buildId,
      bytes:
        manifest.bytes,
    };
  }

  async load() {
    return readJson(
      this.path,
      null,
    );
  }

  async verify(options = {}) {
    const manifest =
      await this.load();

    if (!manifest) {
      return {
        ok:
          options.required !== true,

        missing:
          true,

        path:
          this.path,

        issues:
          options.required
            ? [
                {
                  code:
                    'VIEW_MANIFEST_MISSING',

                  severity:
                    'error',

                  message:
                    'Required View Studio manifest is missing.',

                  remediation:
                    'Run: node raw view:manifest:build --write',
                },
              ]
            : [],
      };
    }

    const validation =
      this.validator.validate(
        manifest,
      );

    const issues = [
      ...validation.issues,
    ];

    if (
      options.expected?.buildId
      && options.expected.buildId
        !== manifest.buildId
    ) {
      issues.push({
        code:
          'VIEW_MANIFEST_DRIFT',

        severity:
          'error',

        message:
          'View Studio manifest drift detected.',
      });
    }

    return {
      ok:
        !issues.some(
          (issue) => (
            issue.severity
            === 'error'
          ),
        ),

      missing:
        false,

      path:
        this.path,

      manifest,

      buildId:
        manifest.buildId,

      issues,
    };
  }

  async diff(current = null) {
    const stored =
      await this.load();

    const next =
      current || await this.build();

    return {
      ok:
        Boolean(stored)
        && stored.buildId
          === next.buildId,

      stored:
        stored?.buildId || null,

      current:
        next.buildId,

      changed:
        !stored
        || stored.buildId
          !== next.buildId,
    };
  }
}

export default ViewStudioManifestManager;
