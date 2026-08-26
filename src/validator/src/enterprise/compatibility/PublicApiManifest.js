'use strict';

const baseline = require('./v1-public-manifest.json');

function collectPrototypeMethods(prototype) {
  const names = new Set();
  let cursor = prototype;
  while (cursor && cursor !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(cursor)) {
      if (typeof prototype[name] === 'function') names.add(name);
    }
    cursor = Object.getPrototypeOf(cursor);
  }
  return Array.from(names).sort();
}

function capturePublicApi(api) {
  const Validator = api.Validator;
  const SchemaValidator = api.SchemaValidator;
  return {
    exports: Object.keys(api).filter((key) => ['Validator', 'SchemaValidator', 'EmailDomainValidator'].includes(key)).sort(),
    validatorStaticMethods: Object.getOwnPropertyNames(Validator).filter((name) => typeof Validator[name] === 'function').sort(),
    schemaValidatorStaticMethods: Object.getOwnPropertyNames(SchemaValidator).filter((name) => typeof SchemaValidator[name] === 'function').sort(),
    schemaValidatorPrototypeMethods: collectPrototypeMethods(SchemaValidator.prototype),
  };
}

function comparePublicApi(current, expected = baseline) {
  const compare = (key) => {
    const actualSet = new Set(current[key] || []);
    const expectedSet = new Set(expected[key] || []);
    return {
      missing: Array.from(expectedSet).filter((name) => !actualSet.has(name)),
      added: Array.from(actualSet).filter((name) => !expectedSet.has(name)),
    };
  };
  const sections = {
    exports: compare('exports'),
    validatorStaticMethods: compare('validatorStaticMethods'),
    schemaValidatorStaticMethods: compare('schemaValidatorStaticMethods'),
    schemaValidatorPrototypeMethods: compare('schemaValidatorPrototypeMethods'),
  };
  const missing = Object.entries(sections).flatMap(([section, result]) => result.missing.map((name) => ({ section, name })));
  // Existing entries are type-stable because this manifest records callable
  // surface names. Keep a dedicated `changed` collection so future manifests
  // can add richer signature/type probes without changing the result contract.
  const changed = [];
  return { ok: missing.length === 0 && changed.length === 0, missing, changed, sections, baselineVersion: expected.version || 1 };
}

module.exports = { baseline, capturePublicApi, comparePublicApi };


