'use strict';

function defineCause(target, cause) {
  if (cause === undefined || cause === null) return;
  try {
    Object.defineProperty(target, 'cause', {
      configurable: true,
      enumerable: false,
      writable: true,
      value: cause,
    });
  } catch {
    target.cause = cause;
  }
}

export class ContainerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = options.name || new.target.name;
    this.code = options.code || 'CONTAINER_ERROR';
    this.details = options.details || null;
    defineCause(this, options.cause);
  }
}

export class CircularDependencyError extends ContainerError {
  constructor(chain) {
    const safeChain = Array.isArray(chain) ? chain : [];
    super(`Circular dependency detected: ${safeChain.map(String).join(' → ')}`, {
      code: 'CONTAINER_CIRCULAR_DEPENDENCY',
      details: { chain: safeChain.slice() },
    });
    this.chain = safeChain;
  }
}

export class MissingServiceError extends ContainerError {
  constructor(serviceName, innerError = null, details = null) {
    super(`Service '${String(serviceName)}' could not be found or auto-wired.`, {
      code: 'CONTAINER_SERVICE_MISSING',
      cause: innerError,
      details: { serviceName, ...(details || {}) },
    });
    this.serviceName = serviceName;
    if (innerError) this.innerError = innerError;
  }
}

export class AliasCycleError extends ContainerError {
  constructor(chain) {
    const safeChain = Array.isArray(chain) ? chain : [];
    super(`Alias cycle detected: ${safeChain.map(String).join(' → ')}`, {
      code: 'CONTAINER_ALIAS_CYCLE',
      details: { chain: safeChain.slice() },
    });
    this.chain = safeChain;
  }
}

export class InvalidBindingError extends ContainerError {
  constructor(key, message, details = null) {
    super(`Invalid binding for '${String(key)}': ${message}`, {
      code: 'CONTAINER_INVALID_BINDING',
      details: { key, ...(details || {}) },
    });
    this.key = key;
  }
}

export class FrozenContainerError extends ContainerError {
  constructor(operation, key = null) {
    super(
      `Container is frozen; '${operation}'${key === null ? '' : ` for '${String(key)}'`} is not allowed.`,
      {
        code: 'CONTAINER_FROZEN',
        details: { operation, key },
      },
    );
  }
}

export class InactiveScopeError extends ContainerError {
  constructor(scope, key) {
    super(`Service '${String(key)}' is scoped to '${String(scope)}' but no matching scope is active.`, {
      code: 'CONTAINER_SCOPE_INACTIVE',
      details: { scope, key },
    });
    this.scope = scope;
    this.key = key;
  }
}

export class ScopeViolationError extends ContainerError {
  constructor(parentKey, parentScope, dependencyKey, dependencyScope) {
    super(
      `Scope violation: '${String(parentKey)}' (${String(parentScope)}) captures ` +
      `'${String(dependencyKey)}' (${String(dependencyScope)}).`,
      {
        code: 'CONTAINER_SCOPE_VIOLATION',
        details: { parentKey, parentScope, dependencyKey, dependencyScope },
      },
    );
  }
}

export class AsyncResolutionRequiredError extends ContainerError {
  constructor(key, phase = 'resolution') {
    super(`Service '${String(key)}' requires asynchronous ${phase}. Use makeAsync()/resolveAsync().`, {
      code: 'CONTAINER_ASYNC_REQUIRED',
      details: { key, phase },
    });
    this.key = key;
  }
}

export class ResolutionTimeoutError extends ContainerError {
  constructor(key, timeoutMs) {
    super(`Resolution of '${String(key)}' exceeded ${Number(timeoutMs)}ms.`, {
      code: 'CONTAINER_RESOLUTION_TIMEOUT',
      details: { key, timeoutMs: Number(timeoutMs) },
    });
  }
}

export class DisposalAggregateError extends ContainerError {
  constructor(errors, message = 'One or more resources failed to dispose.') {
    const list = Array.isArray(errors) ? errors : [];
    super(message, {
      code: 'CONTAINER_DISPOSAL_FAILED',
      details: { count: list.length },
    });
    this.errors = list;
  }
}

export class ProviderError extends ContainerError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PROVIDER_ERROR',
    });
  }
}

export class ProviderDependencyCycleError extends ProviderError {
  constructor(chain) {
    const safeChain = Array.isArray(chain) ? chain : [];
    super(`Provider dependency cycle detected: ${safeChain.join(' → ')}`, {
      code: 'PROVIDER_DEPENDENCY_CYCLE',
      details: { chain: safeChain.slice() },
    });
    this.chain = safeChain;
  }
}

export class ProviderDependencyMissingError extends ProviderError {
  constructor(providerId, dependencyId) {
    super(`Provider '${String(providerId)}' depends on missing provider '${String(dependencyId)}'.`, {
      code: 'PROVIDER_DEPENDENCY_MISSING',
      details: { providerId, dependencyId },
    });
  }
}

export class ProviderRegistrationError extends ProviderError {
  constructor(providerId, cause) {
    super(`Provider '${String(providerId)}' failed during register().`, {
      code: 'PROVIDER_REGISTRATION_FAILED',
      details: { providerId },
      cause,
    });
  }
}

export class ProviderBootError extends ProviderError {
  constructor(providerId, phase, cause) {
    super(`Provider '${String(providerId)}' failed during ${String(phase)}().`, {
      code: 'PROVIDER_BOOT_FAILED',
      details: { providerId, phase },
      cause,
    });
  }
}

export class DeferredProviderError extends ProviderError {
  constructor(providerId, phase, cause) {
    super(`Deferred provider '${String(providerId)}' failed during ${String(phase)}.`, {
      code: 'PROVIDER_DEFERRED_FAILED',
      details: { providerId, phase },
      cause,
    });
  }
}
