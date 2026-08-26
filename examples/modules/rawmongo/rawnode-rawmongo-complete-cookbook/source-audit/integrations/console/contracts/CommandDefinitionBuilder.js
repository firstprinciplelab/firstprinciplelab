'use strict';

import { CommandDescriptor } from './CommandDescriptor.js';

export class CommandDefinitionBuilder {
  constructor(name = '') {
    this.definition = {
      name: String(name || '').trim(), aliases: [], requires: [], optional: [], providers: [],
      middleware: [], examples: [], outputFormats: ['ansi', 'plain', 'json'],
      sensitiveOptions: [], metadata: {},
    };
  }

  static command(name) { return new CommandDefinitionBuilder(name); }
  static define(name) { return new CommandDefinitionBuilder(name); }
  name(value) { this.definition.name = String(value || '').trim(); return this; }
  signature(value) { this.definition.signature = String(value || '').trim(); return this; }
  describe(value) { this.definition.description = String(value || ''); return this; }
  description(value) { return this.describe(value); }
  namespace(value) { this.definition.namespace = String(value || 'general'); return this; }
  alias(...values) { this.definition.aliases.push(...values.flat(Infinity).filter(Boolean).map(String)); return this; }
  aliases(...values) { return this.alias(...values); }
  hidden(value = true) { this.definition.hidden = value === true; return this; }
  deprecated(message = true) { this.definition.deprecated = message; return this; }
  owner(value) { this.definition.owner = value == null ? null : String(value); return this; }
  priority(value) { this.definition.priority = Number(value) || 0; return this; }
  boot(value) { this.definition.boot = String(value || 'application'); return this; }
  require(...services) { this.definition.requires.push(...services.flat(Infinity).filter(Boolean).map(String)); return this; }
  requires(...services) { return this.require(...services); }
  optional(...services) { this.definition.optional.push(...services.flat(Infinity).filter(Boolean).map(String)); return this; }
  provider(...values) { this.definition.providers.push(...values.flat(Infinity).filter(Boolean).map(String)); return this; }
  providers(...values) { return this.provider(...values); }
  through(...middleware) { this.definition.middleware.push(...middleware.flat(Infinity).filter(Boolean)); return this; }
  middleware(...middleware) { return this.through(...middleware); }
  example(...values) { this.definition.examples.push(...values.flat(Infinity).filter(Boolean).map(String)); return this; }
  examples(...values) { return this.example(...values); }
  formats(...values) { this.definition.outputFormats = values.flat(Infinity).filter(Boolean).map(String); return this; }
  sensitive(...values) { this.definition.sensitiveOptions.push(...values.flat(Infinity).filter(Boolean).map(String)); return this; }
  destructive(value = true) { this.definition.destructive = value === true; return this; }
  lock(options = true) { this.definition.lock = options; return this; }
  timeout(milliseconds) { this.definition.timeoutMs = Math.max(0, Number(milliseconds) || 0); return this; }
  invocation(value) { this.definition.invocation = String(value || 'auto'); return this; }
  environments(...values) { this.definition.environments = values.flat(Infinity).filter(Boolean).map(String); return this; }
  tags(...values) { this.definition.tags = [...(this.definition.tags || []), ...values.flat(Infinity).filter(Boolean).map(String)]; return this; }
  remote(value = true) { this.definition.remoteAllowed = value === true; return this; }
  input(options = {}) { this.definition.input = { ...(this.definition.input || {}), ...options }; return this; }
  meta(value = {}) { this.definition.metadata = { ...this.definition.metadata, ...value }; return this; }
  process(value = 'finite') { this.definition.processMode = String(value || 'finite'); return this; }
  longRunning(value = true) { this.definition.processMode = value ? 'long-running' : 'finite'; return this; }
  transports(value = true) { this.definition.allowTransportStart = value === true; return this; }
  transportAutoStart(value = true) { this.definition.allowTransportAutoStart = value === true; return this; }
  background(value = true) { this.definition.allowBackgroundStart = value === true; return this; }
  backgroundAutoStart(value = true) { this.definition.allowBackgroundAutoStart = value === true; return this; }

  binding(key) { this.definition.binding = String(key || ''); this.definition.source = this.definition.binding; return this; }
  module(path, exportName = 'default') { this.definition.modulePath = String(path || ''); this.definition.sourceFile = this.definition.modulePath; this.definition.exportName = String(exportName || 'default'); return this; }
  handler(value) { this.definition.source = value; return this; }

  build(overrides = {}) {
    return new CommandDescriptor({
      ...this.definition, ...overrides,
      aliases: overrides.aliases || this.definition.aliases,
      requires: overrides.requires || this.definition.requires,
      optional: overrides.optional || this.definition.optional,
      providers: overrides.providers || this.definition.providers,
      middleware: overrides.middleware || this.definition.middleware,
      examples: overrides.examples || this.definition.examples,
      outputFormats: overrides.outputFormats || this.definition.outputFormats,
      sensitiveOptions: overrides.sensitiveOptions || this.definition.sensitiveOptions,
      metadata: { ...this.definition.metadata, ...(overrides.metadata || {}) },
    });
  }
  toJSON() { return this.build().toJSON(); }
}

export function defineCommand(name) { return new CommandDefinitionBuilder(name); }
export default CommandDefinitionBuilder;
