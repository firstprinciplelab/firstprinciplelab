'use strict';

import { digest, stableValue } from '../support/index.js';

export class EnvironmentStoryDefinition {
  static id = null;
  static module = null;
  static environment = 'development';
  static sources = Object.freeze({});
  static process = Object.freeze({});
  static expected = Object.freeze({});

  static describe() {
    const value = {
      kind: 'environment-story',
      id: String(this.id || this.name),
      module: this.module ? String(this.module) : null,
      environment: String(this.environment || 'development'),
      sources: stableValue(this.sources || {}),
      processKeys: Object.keys(this.process || {}).sort(),
      expected: stableValue(this.expected || {}),
    };
    return Object.freeze({ ...value, fingerprint: digest(value) });
  }
}

export default EnvironmentStoryDefinition;
