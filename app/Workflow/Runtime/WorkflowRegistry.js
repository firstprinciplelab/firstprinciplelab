'use strict';

import { WorkflowConfigurationError } from '../Errors/WorkflowErrors.js';

export class WorkflowRegistry {
  constructor() {
    this.definitions = new Map();
    this.active = new Map();
  }

  register(definition, options = {}) {
    const key = definition.key();
    const existing = this.definitions.get(key);

    if (
      existing
      && existing.fingerprint !== definition.fingerprint
      && options.replace !== true
    ) {
      throw new WorkflowConfigurationError(
        `Workflow definition '${key}' is already registered with a different fingerprint.`,
      );
    }

    this.definitions.set(key, definition);
    if (options.active !== false) {
      this.active.set(definition.id, definition.version);
    }

    return definition;
  }

  get(id, version = null) {
    const selected = version || this.active.get(String(id));
    return selected
      ? this.definitions.get(`${id}@${selected}`) || null
      : null;
  }

  require(id, version = null) {
    const definition = this.get(id, version);

    if (!definition) {
      throw new WorkflowConfigurationError(
        `Workflow definition '${id}${version ? `@${version}` : ''}' is not registered.`,
        { code: 'WORKFLOW_DEFINITION_NOT_FOUND' },
      );
    }

    return definition;
  }

  activate(id, version) {
    const definition = this.require(id, version);
    this.active.set(definition.id, definition.version);
    return definition;
  }

  all() {
    return Object.freeze([...this.definitions.values()]);
  }

  snapshot() {
    return Object.freeze({
      definitions: this.definitions.size,
      active: Object.freeze(Object.fromEntries(this.active)),
    });
  }
}

export default WorkflowRegistry;
