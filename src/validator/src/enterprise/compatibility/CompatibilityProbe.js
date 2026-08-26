'use strict';

const { capturePublicApi, comparePublicApi, baseline } = require('./PublicApiManifest');

class CompatibilityProbe {
  constructor(api, expected = baseline) { this.api = api; this.expected = expected; }
  capture() { return capturePublicApi(this.api); }
  compare() { return comparePublicApi(this.capture(), this.expected); }
  assert() {
    const comparison = this.compare();
    if (!comparison.ok) {
      const error = new Error(`Validator compatibility check failed: ${comparison.missing.map((item) => `${item.section}:${item.name}`).join(', ')}`);
      error.code = 'VALIDATOR_COMPATIBILITY_FAILURE';
      error.details = comparison;
      throw error;
    }
    return comparison;
  }
}

module.exports = { CompatibilityProbe };


