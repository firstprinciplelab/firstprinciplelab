'use strict';

import {
  hmacSha256,
  safeEqualHex,
  sha256,
  stableStringify,
} from '../support/index.js';

function manifestBody(manifest) {
  const body = { ...manifest };
  delete body.signature;
  delete body.bytes;
  return body;
}

function buildBody(manifest) {
  const body = manifestBody(manifest);
  delete body.buildId;
  return body;
}

export class UdpStudioManifestValidator {
  validate(manifest, options = {}) {
    const issues = [];

    if (!manifest || typeof manifest !== 'object') {
      return {
        ok: false,
        issues: [{
          code: 'UDP_MANIFEST_INVALID',
          severity: 'error',
          message: 'UDP Studio manifest must be an object.',
        }],
        fingerprint: null,
      };
    }

    if (manifest.protocol !== 'udp') {
      issues.push({
        code: 'UDP_MANIFEST_PROTOCOL',
        severity: 'error',
        message: 'Manifest is not a UDP Studio manifest.',
      });
    }
    if (Number(manifest.schemaVersion || 0) < 2) {
      issues.push({
        code: 'UDP_MANIFEST_SCHEMA_UNSUPPORTED',
        severity: 'error',
        message: 'UDP Studio manifest schema version is unsupported.',
      });
    }

    const calculatedBuildId = sha256(stableStringify(buildBody(manifest)));
    if (!manifest.buildId) {
      issues.push({
        code: 'UDP_MANIFEST_BUILD_ID_MISSING',
        severity: 'error',
        message: 'UDP Studio manifest buildId is missing.',
      });
    } else if (manifest.buildId !== calculatedBuildId) {
      issues.push({
        code: 'UDP_MANIFEST_BUILD_ID_INVALID',
        severity: 'error',
        expected: calculatedBuildId,
        actual: manifest.buildId,
        message: 'UDP Studio manifest buildId does not match its contents.',
      });
    }

    const signature = options.signature || manifest.signature || null;
    const requireSignature = options.requireSignature === true;
    if (requireSignature && !signature) {
      issues.push({
        code: 'UDP_MANIFEST_SIGNATURE_MISSING',
        severity: 'error',
        message: 'UDP Studio manifest signature is required.',
      });
    }
    if (signature) {
      if (!options.key) {
        issues.push({
          code: 'UDP_MANIFEST_SIGNATURE_KEY_MISSING',
          severity: 'error',
          message: 'A signing key is required to verify the UDP Studio manifest signature.',
        });
      } else {
        const expected = hmacSha256(options.key, stableStringify(manifestBody(manifest)));
        if (!safeEqualHex(signature, expected)) {
          issues.push({
            code: 'UDP_MANIFEST_SIGNATURE_INVALID',
            severity: 'error',
            message: 'UDP Studio manifest signature is invalid.',
          });
        }
      }
    }

    const current = options.current || null;
    if (current?.buildId && manifest.buildId !== current.buildId) {
      issues.push({
        code: 'UDP_MANIFEST_DRIFT',
        severity: 'error',
        expected: current.buildId,
        actual: manifest.buildId,
        message: 'UDP Studio manifest differs from the current compiled contract.',
      });
    }

    return {
      ok: !issues.some((entry) => entry.severity === 'error'),
      issues,
      fingerprint: sha256(stableStringify(manifestBody(manifest))),
      buildId: manifest.buildId || null,
    };
  }
}

export default UdpStudioManifestValidator;
