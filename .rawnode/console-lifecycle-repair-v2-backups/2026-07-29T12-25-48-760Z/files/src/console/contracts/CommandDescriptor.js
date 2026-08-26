'use strict';

import { commandNamespace, firstToken, normalizeName, uniqueStrings } from '../support/values.js';

export class CommandDescriptor {
  constructor(input = {}) {
    const signature = String(input.signature || input.name || '').trim();
    const name = normalizeName(input.name || firstToken(signature));
    if (!name) throw new TypeError('CommandDescriptor requires a command name or signature.');
    this.name = name;
    this.signature = signature || name;
    this.description = String(input.description || '');
    this.namespace = String(input.namespace || commandNamespace(name));
    this.aliases = Object.freeze(uniqueStrings(input.aliases));
    this.hidden = input.hidden === true;
    this.deprecated = input.deprecated || false;
    this.owner = input.owner || null;
    this.source = input.source || null;
    this.registrationSource = input.registrationSource || 'manual';
    this.binding = input.binding || null;
    this.modulePath = input.modulePath || null;
    this.exportName = input.exportName || null;
    this.priority = Number.isFinite(Number(input.priority)) ? Number(input.priority) : 0;
    this.boot = input.boot || 'application';
    this.requires = Object.freeze(uniqueStrings(input.requires));
    this.optional = Object.freeze(uniqueStrings(input.optional));
    this.environments = Object.freeze(uniqueStrings(input.environments));
    this.middleware = Object.freeze([...(input.middleware || [])]);
    this.examples = Object.freeze(uniqueStrings(input.examples, { caseSensitive: true }));
    this.outputFormats = Object.freeze(uniqueStrings(input.outputFormats || ['ansi', 'plain', 'json']));
    this.sensitiveOptions = Object.freeze(uniqueStrings(input.sensitiveOptions));
    this.destructive = input.destructive === true;
    this.lock = input.lock || null;
    this.timeoutMs = Number.isFinite(Number(input.timeoutMs)) ? Math.max(0, Number(input.timeoutMs)) : 0;
    this.invocation = input.invocation || 'auto';
    this.input = Object.freeze({ ...(input.input || {}) });
    this.remoteAllowed = input.remoteAllowed !== false;
    this.tags = Object.freeze(uniqueStrings(input.tags));
    this.metadata = Object.freeze({ ...(input.metadata || {}) });
    this.registeredAt = input.registeredAt || new Date().toISOString();
    Object.freeze(this);
  }

  toJSON() {
    return {
      name: this.name,
      signature: this.signature,
      description: this.description,
      namespace: this.namespace,
      aliases: [...this.aliases],
      hidden: this.hidden,
      deprecated: this.deprecated,
      owner: this.owner,
      source: this.source,
      registrationSource: this.registrationSource,
      binding: this.binding,
      modulePath: this.modulePath,
      exportName: this.exportName,
      priority: this.priority,
      boot: this.boot,
      requires: [...this.requires],
      optional: [...this.optional],
      environments: [...this.environments],
      middleware: this.middleware.map((value) => typeof value === 'string' ? value : value?.name || '[middleware]'),
      examples: [...this.examples],
      outputFormats: [...this.outputFormats],
      sensitiveOptions: [...this.sensitiveOptions],
      destructive: this.destructive,
      lock: this.lock,
      timeoutMs: this.timeoutMs,
      invocation: this.invocation,
      input: { ...this.input },
      remoteAllowed: this.remoteAllowed,
      tags: [...this.tags],
      metadata: { ...this.metadata },
      registeredAt: this.registeredAt,
    };
  }
}

export default CommandDescriptor;
