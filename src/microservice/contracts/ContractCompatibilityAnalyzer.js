'use strict';

import { stableStringify, versionsCompatible } from '../support/safe.js';

/**
 * Deployment-time compatibility and policy analyzer.
 *
 * The analyzer is deliberately conservative: a change is reported when its
 * compatibility cannot be proven from the declarative contract. Applications
 * can acknowledge warnings, but error-level findings must be accompanied by a
 * deliberate version-policy change or an explicit deployment override.
 */
export class ContractCompatibilityAnalyzer {
  analyze(previous, next, options = {}) {
    const policy = options.policy || 'major';
    const strictSchemas = options.strictSchemas === true;
    const issues = [];
    const before = normalize(previous);
    const after = normalize(next);

    for (const [serviceName, service] of before) {
      const candidate = after.get(serviceName);
      if (!candidate) {
        issue(issues, 'error', 'SERVICE_REMOVED', { service: serviceName });
        continue;
      }

      if (!versionsCompatible(service.version, candidate.version, policy)) {
        issue(issues, 'error', 'SERVICE_VERSION_INCOMPATIBLE', {
          service: serviceName,
          previous: service.version,
          next: candidate.version,
          policy,
        });
      }

      compareSet(issues, {
        previous: service.capabilities,
        next: candidate.capabilities,
        removedCode: 'SERVICE_CAPABILITY_REMOVED',
        addedCode: 'SERVICE_CAPABILITY_ADDED',
        service: serviceName,
        removedLevel: 'error',
        addedLevel: 'info',
      });
      compareDependencies(issues, serviceName, service.dependencies, candidate.dependencies);

      const previousOperations = new Map(Object.entries(service.operations || {}));
      const nextOperations = new Map(Object.entries(candidate.operations || {}));
      for (const [operationName, operation] of previousOperations) {
        const replacement = nextOperations.get(operationName);
        if (!replacement) {
          issue(issues, 'error', 'OPERATION_REMOVED', {
            service: serviceName,
            operation: operationName,
          });
          continue;
        }
        compareOperation(
          issues,
          serviceName,
          operationName,
          operation,
          replacement,
          { policy, strictSchemas },
        );
      }
    }

    for (const [serviceName, service] of after) {
      if (!before.has(serviceName)) {
        issue(issues, 'info', 'SERVICE_ADDED', {
          service: serviceName,
          version: service.version,
        });
      }
    }

    const breaking = issues.filter((entry) => entry.level === 'error');
    const warnings = issues.filter((entry) => entry.level === 'warning');
    const information = issues.filter((entry) => entry.level === 'info');
    return {
      ok: breaking.length === 0,
      compatible: breaking.length === 0,
      policy,
      issues,
      breaking,
      warnings,
      information,
      summary: {
        errors: breaking.length,
        warnings: warnings.length,
        information: information.length,
      },
    };
  }
}

function compareOperation(issues, service, operationName, before, after, options) {
  const context = { service, operation: operationName };

  if (!versionsCompatible(before.version, after.version, options.policy)) {
    issue(issues, 'error', 'OPERATION_VERSION_INCOMPATIBLE', {
      ...context,
      previous: before.version,
      next: after.version,
      policy: options.policy,
    });
  }
  if (before.kind !== after.kind) {
    issue(issues, 'error', 'OPERATION_KIND_CHANGED', {
      ...context,
      previous: before.kind,
      next: after.kind,
    });
  }
  if (before.delivery !== after.delivery) {
    issue(issues, 'error', 'OPERATION_DELIVERY_CHANGED', {
      ...context,
      previous: before.delivery,
      next: after.delivery,
    });
  }
  if (before.idempotent !== after.idempotent) {
    issue(
      issues,
      'error',
      before.idempotent ? 'OPERATION_IDEMPOTENCY_WEAKENED' : 'OPERATION_IDEMPOTENCY_STRENGTHENED',
      { ...context, previous: before.idempotent, next: after.idempotent },
    );
  }
  if (before.readOnly === true && after.readOnly !== true) {
    issue(issues, 'error', 'OPERATION_READ_ONLY_REMOVED', context);
  }

  compareIdempotency(issues, context, before.idempotency, after.idempotency);
  compareAuthorization(issues, context, before.authorization, after.authorization);
  compareSchemas(issues, context, before.input, after.input, 'input', options);
  compareSchemas(issues, context, before.output, after.output, 'output', options);
  compareErrors(issues, context, before.errors, after.errors);

  const previousTransports = strings(before.transports);
  const nextTransports = strings(after.transports);
  const removedTransports = previousTransports.filter((transport) => !nextTransports.includes(transport));
  if (removedTransports.length) {
    const common = previousTransports.filter((transport) => nextTransports.includes(transport));
    issue(
      issues,
      common.length ? 'warning' : 'error',
      common.length ? 'OPERATION_TRANSPORT_REMOVED' : 'OPERATION_TRANSPORTS_REPLACED',
      { ...context, transports: removedTransports, remaining: common },
    );
  }

  if (stableStringify(before.partitionKey ?? null) !== stableStringify(after.partitionKey ?? null)) {
    issue(issues, 'error', 'OPERATION_PARTITION_KEY_CHANGED', {
      ...context,
      previous: serializable(before.partitionKey),
      next: serializable(after.partitionKey),
    });
  }

  const previousTimeout = finite(before.timeoutMs);
  const nextTimeout = finite(after.timeoutMs);
  if (previousTimeout && nextTimeout && nextTimeout < previousTimeout) {
    issue(issues, 'warning', 'OPERATION_TIMEOUT_REDUCED', {
      ...context,
      previous: previousTimeout,
      next: nextTimeout,
    });
  }

  if (before.retry?.enabled === true && after.retry?.enabled === false) {
    issue(issues, 'warning', 'OPERATION_RETRY_DISABLED', context);
  }
}

function compareIdempotency(issues, context, before = {}, after = {}) {
  if (Boolean(before?.required) !== Boolean(after?.required)) {
    issue(
      issues,
      'error',
      before?.required ? 'OPERATION_IDEMPOTENCY_REQUIREMENT_REMOVED' : 'OPERATION_IDEMPOTENCY_REQUIREMENT_ADDED',
      { ...context, previous: Boolean(before?.required), next: Boolean(after?.required) },
    );
  }
  if (stableStringify(before?.key ?? null) !== stableStringify(after?.key ?? null)) {
    issue(issues, 'error', 'OPERATION_IDEMPOTENCY_KEY_CHANGED', {
      ...context,
      previous: serializable(before?.key),
      next: serializable(after?.key),
    });
  }
}

function compareAuthorization(issues, context, before = {}, after = {}) {
  comparePolicyField(issues, context, 'permission', before?.permission, after?.permission);
  comparePolicyField(issues, context, 'policy', before?.policy, after?.policy);
  if (Boolean(before?.tenantRequired) !== Boolean(after?.tenantRequired)) {
    issue(
      issues,
      'error',
      before?.tenantRequired
        ? 'OPERATION_TENANT_REQUIREMENT_REMOVED'
        : 'OPERATION_TENANT_REQUIREMENT_ADDED',
      {
        ...context,
        previous: Boolean(before?.tenantRequired),
        next: Boolean(after?.tenantRequired),
      },
    );
  }
}

function comparePolicyField(issues, context, field, before, after) {
  if (stableStringify(before ?? null) === stableStringify(after ?? null)) return;
  let code;
  if (before && !after) code = `OPERATION_${field.toUpperCase()}_REMOVED`;
  else if (!before && after) code = `OPERATION_${field.toUpperCase()}_ADDED`;
  else code = `OPERATION_${field.toUpperCase()}_CHANGED`;
  issue(issues, 'error', code, {
    ...context,
    previous: serializable(before),
    next: serializable(after),
  });
}

function compareSchemas(issues, context, before, after, direction, options) {
  if (stableStringify(before ?? null) === stableStringify(after ?? null)) return;
  if (before == null || after == null) {
    issue(issues, before == null ? 'warning' : 'error', `OPERATION_${direction.toUpperCase()}_SCHEMA_${before == null ? 'ADDED' : 'REMOVED'}`, context);
    return;
  }

  const schemaIssues = analyzeSchema(before, after, direction);
  if (!schemaIssues.length) {
    issue(
      issues,
      options.strictSchemas ? 'error' : 'warning',
      `OPERATION_${direction.toUpperCase()}_SCHEMA_CHANGED`,
      context,
    );
    return;
  }
  for (const schemaIssue of schemaIssues) {
    issue(issues, schemaIssue.level, `OPERATION_${direction.toUpperCase()}_${schemaIssue.code}`, {
      ...context,
      path: schemaIssue.path,
      previous: schemaIssue.previous,
      next: schemaIssue.next,
    });
  }
}

function analyzeSchema(before, after, direction, path = '$') {
  if (!plainObject(before) || !plainObject(after)) {
    return [{
      level: 'warning',
      code: 'SCHEMA_CHANGED',
      path,
      previous: serializable(before),
      next: serializable(after),
    }];
  }

  const output = [];
  if (before.type && after.type && stableStringify(before.type) !== stableStringify(after.type)) {
    output.push({ level: 'error', code: 'TYPE_CHANGED', path, previous: before.type, next: after.type });
  }

  const previousRequired = new Set(strings(before.required));
  const nextRequired = new Set(strings(after.required));
  if (direction === 'input') {
    for (const key of nextRequired) {
      if (!previousRequired.has(key)) output.push({ level: 'error', code: 'REQUIRED_FIELD_ADDED', path: `${path}.${key}` });
    }
  } else {
    for (const key of previousRequired) {
      if (!nextRequired.has(key)) output.push({ level: 'error', code: 'REQUIRED_FIELD_REMOVED', path: `${path}.${key}` });
    }
  }

  const previousProperties = plainObject(before.properties) ? before.properties : {};
  const nextProperties = plainObject(after.properties) ? after.properties : {};
  for (const [key, value] of Object.entries(previousProperties)) {
    if (!(key in nextProperties)) {
      output.push({
        level: direction === 'output' ? 'error' : 'warning',
        code: 'PROPERTY_REMOVED',
        path: `${path}.${key}`,
      });
      continue;
    }
    output.push(...analyzeSchema(value, nextProperties[key], direction, `${path}.${key}`));
  }

  if (Array.isArray(before.enum) && Array.isArray(after.enum)) {
    const narrowed = before.enum.filter((entry) => !after.enum.some((candidate) => stableStringify(candidate) === stableStringify(entry)));
    if (narrowed.length) {
      output.push({
        level: 'error',
        code: 'ENUM_NARROWED',
        path,
        previous: before.enum,
        next: after.enum,
      });
    }
  }

  if (before.additionalProperties !== false && after.additionalProperties === false) {
    output.push({ level: 'error', code: 'ADDITIONAL_PROPERTIES_REJECTED', path });
  }
  return dedupe(output);
}

function compareErrors(issues, context, before = [], after = []) {
  const previous = new Map((before || []).map((entry) => [errorIdentity(entry), entry]));
  const next = new Map((after || []).map((entry) => [errorIdentity(entry), entry]));
  for (const [identity, entry] of previous) {
    const replacement = next.get(identity);
    if (!replacement) {
      issue(issues, 'error', 'OPERATION_ERROR_REMOVED', { ...context, error: identity });
      continue;
    }
    if (stableStringify(entry) !== stableStringify(replacement)) {
      issue(issues, 'warning', 'OPERATION_ERROR_CHANGED', {
        ...context,
        error: identity,
        previous: entry,
        next: replacement,
      });
    }
  }
}

function compareDependencies(issues, service, before = [], after = []) {
  const previous = new Map((before || []).map((entry) => [entry.service, entry]));
  const next = new Map((after || []).map((entry) => [entry.service, entry]));
  for (const [name, dependency] of previous) {
    const replacement = next.get(name);
    if (!replacement) {
      issue(issues, dependency.optional ? 'warning' : 'error', 'SERVICE_DEPENDENCY_REMOVED', {
        service,
        dependency: name,
        optional: Boolean(dependency.optional),
      });
      continue;
    }
    if (dependency.optional === true && replacement.optional !== true) {
      issue(issues, 'error', 'SERVICE_DEPENDENCY_BECAME_REQUIRED', { service, dependency: name });
    }
    if (
      dependency.version
      && replacement.version
      && !versionsCompatible(dependency.version, replacement.version, 'major')
    ) {
      issue(issues, 'error', 'SERVICE_DEPENDENCY_VERSION_CHANGED', {
        service,
        dependency: name,
        previous: dependency.version,
        next: replacement.version,
      });
    }
  }
}

function compareSet(issues, options) {
  const previous = strings(options.previous);
  const next = strings(options.next);
  const removed = previous.filter((value) => !next.includes(value));
  const added = next.filter((value) => !previous.includes(value));
  if (removed.length) issue(issues, options.removedLevel, options.removedCode, { service: options.service, values: removed });
  if (added.length) issue(issues, options.addedLevel, options.addedCode, { service: options.service, values: added });
}

function normalize(input) {
  if (!input) return new Map();
  const source = input?.toJSON && input?.name
    ? [input.toJSON()]
    : Array.isArray(input)
      ? input.map((entry) => entry?.toJSON?.() || entry)
      : input?.services || input?.manifest?.services || input?.contracts?.services || [];
  return new Map(source.map((service) => [service.name, service?.toJSON?.() || service]));
}

function issue(collection, level, code, details = {}) {
  collection.push({ level, code, ...details });
}
function strings(value) {
  return [...new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String))];
}
function errorIdentity(entry) {
  if (typeof entry === 'string') return entry;
  return String(entry?.code || entry?.name || entry?.type || stableStringify(entry));
}
function plainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}
function serializable(value) {
  if (typeof value === 'function') return `[Function:${value.name || 'anonymous'}]`;
  return value ?? null;
}
function dedupe(issues) {
  const seen = new Set();
  return issues.filter((entry) => {
    const key = stableStringify(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default ContractCompatibilityAnalyzer;
