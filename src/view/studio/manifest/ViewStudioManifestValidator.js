'use strict';

import {
  sha256,
  stableStringify,
} from '../support/index.js';

export class ViewStudioManifestValidator {
  constructor(options = {}) {
    this.maxBytes =
      Math.max(
        1,
        Number(options.maxBytes)
          || 16 * 1024 * 1024,
      );
  }

  validate(manifest) {
    const issues = [];

    if (
      !manifest
      || typeof manifest
        !== 'object'
    ) {
      return {
        ok: false,
        issues: [
          {
            code:
              'VIEW_MANIFEST_INVALID',

            severity:
              'error',

            message:
              'View Studio manifest must be an object.',
          },
        ],
      };
    }

    if (manifest.schemaVersion !== 1) {
      issues.push({
        code:
          'VIEW_MANIFEST_SCHEMA',

        severity:
          'error',

        message:
          `Unsupported View Studio manifest schema [${manifest.schemaVersion}].`,
      });
    }

    if (!manifest.buildId) {
      issues.push({
        code:
          'VIEW_MANIFEST_BUILD_ID',

        severity:
          'error',

        message:
          'View Studio manifest buildId is missing.',
      });
    } else {
      const stable = {
        ...manifest,
      };

      delete stable.buildId;
      delete stable.bytes;

      const expected =
        sha256(
          stableStringify(stable),
        );

      if (
        expected
        !== manifest.buildId
      ) {
        issues.push({
          code:
            'VIEW_MANIFEST_HASH',

          severity:
            'error',

          message:
            'View Studio manifest buildId does not match stable content.',
        });
      }
    }

    const serialized =
      stableStringify(manifest);

    if (
      Buffer.byteLength(serialized)
      > this.maxBytes
    ) {
      issues.push({
        code:
          'VIEW_MANIFEST_BYTES',

        severity:
          'error',

        message:
          `View Studio manifest exceeds ${this.maxBytes} bytes.`,
      });
    }

    if (
      /"(?:password|secret|token|privateKey|apiKey|session)"\s*:\s*"(?!\[REDACTED\])/i
        .test(serialized)
    ) {
      issues.push({
        code:
          'VIEW_MANIFEST_SECRET',

        severity:
          'error',

        message:
          'View Studio manifest appears to contain a secret value.',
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

      issues,
    };
  }
}

export default ViewStudioManifestValidator;
