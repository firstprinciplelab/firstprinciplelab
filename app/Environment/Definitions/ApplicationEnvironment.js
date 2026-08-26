'use strict';

import { EnvironmentModuleDefinition } from '#dotenv/studio/index.js';

export default class ApplicationEnvironment extends EnvironmentModuleDefinition {
  static id = 'application';
  static version = '1.0.0';
  static prefix = 'APP_';
  static fragment = '00-application.env';
  static owner = 'rawnode-application';

  static variables = Object.freeze({
    APP_ENV: Object.freeze({
      type: 'enum',
      enum: ['development', 'testing', 'staging', 'production'],
      required: true,
      lifecycle: 'bootstrap',
      classification: 'internal',
      allowedSources: ['bootstrap', 'process'],
      description: 'Select the active RawNode application environment.',
    }),
    APP_NAME: Object.freeze({
      type: 'string',
      default: 'RawNode',
      lifecycle: 'restart',
      classification: 'public',
      allowedSources: ['fragment', 'environment', 'local', 'environment-local', 'process'],
    }),
    APP_KEY: Object.freeze({
      type: 'string',
      requiredIn: ['production'],
      lifecycle: 'rotatable',
      classification: 'secret',
      allowedSources: ['secret', 'process', 'secret-provider'],
      maxBytes: 4096,
    }),
  });
}
