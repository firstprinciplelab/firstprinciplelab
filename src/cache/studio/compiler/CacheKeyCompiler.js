'use strict';

import { digest } from '../support/index.js';

export class CacheKeyCompiler {
  compile(definition) {
    const value = definition?.definition || definition || {};
    const identity = Object.freeze({
      store: value.store,
      scope: value.scope,
      namespace: value.namespace,
      keyTemplate: value.keyTemplate,
      tags: Object.freeze([...(value.tags || [])]),
      version: value.version,
    });
    return Object.freeze({
      ...identity,
      fingerprint: digest(identity),
    });
  }

  explain(record, variables = {}) {
    const Target = record?.target || record;
    const value = record?.definition
      || (typeof Target?.describe === 'function' ? Target.describe() : record);
    const compiled = this.compile(value);
    let logicalKey = null;
    let tags = [];
    let error = null;
    let compiledVariables = variables;
    let namespace = value?.namespace || null;
    try {
      compiledVariables = typeof Target?.compileVariables === 'function'
        ? Target.compileVariables(variables)
        : variables;
      logicalKey = typeof Target?.key === 'function'
        ? Target.key(compiledVariables)
        : value.keyTemplate;
      tags = typeof Target?.tagsFor === 'function'
        ? Target.tagsFor(compiledVariables)
        : value.tags || [];
      namespace = typeof Target?.namespaceFor === 'function'
        ? Target.namespaceFor(compiledVariables)
        : namespace;
    } catch (caught) {
      error = caught.message;
    }
    const redactedVariables = typeof Target?.variableContract === 'function'
      ? Target.variableContract().redact(compiledVariables)
      : compiledVariables;
    return Object.freeze({
      ok: !error,
      definition: value?.id || null,
      variables: redactedVariables,
      logicalKey,
      namespace,
      store: value?.store || null,
      tags,
      compiled,
      error,
    });
  }
}

export default CacheKeyCompiler;
