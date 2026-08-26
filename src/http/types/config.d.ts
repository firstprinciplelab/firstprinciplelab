import type { Dictionary, HttpProfile, HttpServerOptions } from './index.js';

export interface RawNodeHttpConfiguration extends Dictionary {
  profile: HttpProfile;
  server: HttpServerOptions;
  context: Dictionary;
  metrics: Dictionary;
  eventLoop: Dictionary;
  diagnostics: Dictionary;
  security: Dictionary;
}

declare const config: Readonly<RawNodeHttpConfiguration>;
export default config;
