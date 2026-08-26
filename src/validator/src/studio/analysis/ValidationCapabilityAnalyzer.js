'use strict';

const { classifyRule } = require('../../manifest/RuleCapabilityCatalog');

class ValidationCapabilityAnalyzer {
  analyze(compiled) {
    const capabilities = new Map();
    const targets = new Map();
    const deferred = [];
    const workerUnsafe = [];
    let operations = 0;
    for (const field of compiled?.fields || []) {
      for (const operation of field.operations || []) {
        operations++;
        const classification = classifyRule(operation);
        for (const capability of classification.capabilities) capabilities.set(capability, (capabilities.get(capability) || 0) + 1);
        for (const target of classification.targets) targets.set(target, (targets.get(target) || 0) + 1);
        if (!classification.targets.includes('browser')) deferred.push({ field: field.field, rule: operation.name, capabilities: classification.capabilities });
        if (!operation.workerSafe) workerUnsafe.push({ field: field.field, rule: operation.name });
      }
    }
    const browserOperations = targets.get('browser') || 0;
    return Object.freeze({
      ok: true,
      operations,
      portable: browserOperations,
      serverOnly: deferred.length,
      browserCoverage: operations ? browserOperations / operations : 1,
      workerSafe: workerUnsafe.length === 0 && compiled?.workerSafe === true,
      capabilities: Object.freeze(Object.fromEntries([...capabilities].sort(([a], [b]) => a.localeCompare(b)))),
      targets: Object.freeze(Object.fromEntries([...targets].sort(([a], [b]) => a.localeCompare(b)))),
      deferred: Object.freeze(deferred),
      workerUnsafe: Object.freeze(workerUnsafe),
    });
  }
}

module.exports = { ValidationCapabilityAnalyzer };
