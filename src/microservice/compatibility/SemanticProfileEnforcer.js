'use strict';

import {
  ContractViolationError,
  SignatureVerificationError,
} from '../errors/MicroserviceError.js';
import { versionsCompatible } from '../support/safe.js';
import { resolveMicroserviceCompatibilityProfile } from './CompatibilityProfile.js';

/**
 * Converts compatibility-profile declarations into executable admission policy.
 *
 * The enforcer is deliberately side-effect free. It decides semantic policy;
 * cryptography, durable storage, discovery I/O and transport execution remain
 * owned by their specialized components.
 */
export class SemanticProfileEnforcer {
  constructor(profile = {}, options = {}) {
    const resolved = typeof profile === 'string'
      ? resolveMicroserviceCompatibilityProfile(profile)
      : profile || {};
    this.profile = Object.freeze({ ...resolved });
    this.versionPolicy = String(options.versionPolicy || 'major');
    this.operationVersionPolicy = String(options.operationVersionPolicy || 'exact');
  }

  validateEnvelope(envelope, service, operation, options = {}) {
    const remote = options.remote !== false;
    const now = finite(options.now, Date.now());
    const profile = this.profile;
    const enforceMetadata = remote || options.enforceLocalContracts === true;

    if (profile.requireDeadlines && enforceMetadata) {
      const deadlineAt = Number(envelope?.deadlineAt);
      if (!Number.isFinite(deadlineAt) || deadlineAt <= now) {
        throw violation(
          'The active microservice profile requires a valid future deadline.',
          'MICROSERVICE_DEADLINE_REQUIRED',
          service,
          operation,
          { deadlineAt: envelope?.deadlineAt ?? null, now },
        );
      }
    }

    if (profile.requireContractHash && enforceMetadata && !nonEmpty(envelope?.contractHash)) {
      throw violation(
        'The active microservice profile requires a contract hash.',
        'MICROSERVICE_CONTRACT_HASH_REQUIRED',
        service,
        operation,
      );
    }

    if (profile.requireServiceVersion && enforceMetadata && !nonEmpty(envelope?.serviceVersion)) {
      throw violation(
        'The active microservice profile requires an explicit service version.',
        'MICROSERVICE_SERVICE_VERSION_REQUIRED',
        service,
        operation,
      );
    }

    if ((profile.requireOperationVersion || profile.strictContracts) && enforceMetadata && !nonEmpty(envelope?.operationVersion || envelope?.version)) {
      throw violation(
        'The active microservice profile requires an explicit operation version.',
        'MICROSERVICE_OPERATION_VERSION_REQUIRED',
        service,
        operation,
      );
    }

    if (profile.requireAttemptIdentity && enforceMetadata && !nonEmpty(envelope?.attemptId)) {
      throw violation(
        'The active microservice profile requires an explicit attempt identity.',
        'MICROSERVICE_ATTEMPT_ID_REQUIRED',
        service,
        operation,
      );
    }

    if (
      operation?.kind === 'command'
      && operation?.delivery !== 'at-most-once'
      && profile.requireIdempotencyForCommands
      && !nonEmpty(envelope?.idempotencyKey)
    ) {
      throw violation(
        `Command '${service?.name || envelope?.service}.${operation.name}' requires an idempotency key.`,
        'MICROSERVICE_IDEMPOTENCY_REQUIRED',
        service,
        operation,
      );
    }

    if (profile.strictContracts && operation && envelope?.kind !== operation.kind) {
      throw violation(
        'Microservice operation kind mismatch.',
        'MICROSERVICE_OPERATION_KIND_MISMATCH',
        service,
        operation,
        { expected: operation.kind, actual: envelope?.kind ?? null },
      );
    }

    if (service && nonEmpty(envelope?.contractHash) && envelope.contractHash !== service.contractHash) {
      throw violation(
        'Microservice contract hash mismatch.',
        'MICROSERVICE_CONTRACT_HASH_MISMATCH',
        service,
        operation,
        { expected: service.contractHash, actual: envelope.contractHash },
      );
    }

    if (
      service
      && nonEmpty(envelope?.serviceVersion)
      && !versionsCompatible(service.version, envelope.serviceVersion, options.versionPolicy || this.versionPolicy)
    ) {
      throw violation(
        'Microservice service version is incompatible.',
        'MICROSERVICE_SERVICE_VERSION_INCOMPATIBLE',
        service,
        operation,
        {
          expected: service.version,
          actual: envelope.serviceVersion,
          policy: options.versionPolicy || this.versionPolicy,
        },
      );
    }

    const operationVersion = envelope?.operationVersion || envelope?.version;
    if (
      operation
      && nonEmpty(operationVersion)
      && !versionsCompatible(
        operation.version,
        operationVersion,
        options.operationVersionPolicy || this.operationVersionPolicy,
      )
    ) {
      throw violation(
        'Microservice operation version is incompatible.',
        'MICROSERVICE_OPERATION_VERSION_INCOMPATIBLE',
        service,
        operation,
        {
          expected: operation.version,
          actual: operationVersion,
          policy: options.operationVersionPolicy || this.operationVersionPolicy,
        },
      );
    }

    if (this.requiresSignature({ remote }) && !envelope?.signature) {
      throw new SignatureVerificationError(
        remote
          ? 'Unsigned remote microservice envelopes are rejected by the active profile.'
          : 'Unsigned local microservice envelopes are rejected by the active profile.',
        {
          code: 'MICROSERVICE_SIGNATURE_REQUIRED',
          service: service?.name || envelope?.service || null,
          operation: operation?.name || envelope?.operation || null,
        },
      );
    }

    return true;
  }

  requiresSignature(options = {}) {
    const remote = options.remote !== false;
    if (remote) {
      if (this.profile.allowUnsignedRemoteEnvelopes != null) {
        return this.profile.allowUnsignedRemoteEnvelopes !== true;
      }
      return this.profile.allowUnsignedEnvelopes === false;
    }
    if (this.profile.allowUnsignedLocalEnvelopes != null) {
      return this.profile.allowUnsignedLocalEnvelopes !== true;
    }
    return false;
  }

  shouldSign(options = {}) {
    if (options.sign === false) return false;
    if (options.sign === true) return true;
    return this.requiresSignature(options);
  }

  discoveryOptions(options = {}) {
    return {
      ...options,
      failClosed: options.failClosed ?? this.profile.failClosedDiscovery === true,
      allowStale: options.allowStale ?? this.profile.allowStaleDiscovery !== false,
      includeDegraded: options.includeDegraded ?? this.profile.advertiseDegradedInstances === true,
      requireServiceVersion: options.requireServiceVersion ?? this.profile.requireServiceVersion === true,
      requireContractHash: options.requireContractHash ?? this.profile.requireContractHash === true,
      versionPolicy: options.versionPolicy || this.versionPolicy,
    };
  }

  allowTransportFallback(options = {}) {
    if (options.allowTransportFallback != null) return options.allowTransportFallback === true;
    return this.profile.allowAutomaticTransportFallback === true;
  }

  retryContext(context = {}) {
    return {
      ...context,
      retryNonIdempotent: context.retryNonIdempotent ?? this.profile.retryNonIdempotent === true,
    };
  }

  snapshot() {
    return Object.freeze({
      profile: this.profile.name || 'custom',
      versionPolicy: this.versionPolicy,
      operationVersionPolicy: this.operationVersionPolicy,
      enforced: Object.freeze({
        strictContracts: this.profile.strictContracts === true,
        requireServiceVersion: this.profile.requireServiceVersion === true,
        requireOperationVersion: (this.profile.requireOperationVersion || this.profile.strictContracts) === true,
        requireContractHash: this.profile.requireContractHash === true,
        requireDeadlines: this.profile.requireDeadlines === true,
        requireAttemptIdentity: this.profile.requireAttemptIdentity === true,
        requireIdempotencyForCommands: this.profile.requireIdempotencyForCommands === true,
        allowAutomaticTransportFallback: this.profile.allowAutomaticTransportFallback === true,
        allowUnsignedLocalEnvelopes: !this.requiresSignature({ remote: false }),
        allowUnsignedRemoteEnvelopes: !this.requiresSignature({ remote: true }),
        requireSigningKeyAtBoot: this.profile.requireSigningKeyAtBoot === true,
        failClosedDiscovery: this.profile.failClosedDiscovery === true,
        allowStaleDiscovery: this.profile.allowStaleDiscovery !== false,
        failClosedSecurity: this.profile.failClosedSecurity === true,
        advertiseDegradedInstances: this.profile.advertiseDegradedInstances === true,
        retryNonIdempotent: this.profile.retryNonIdempotent === true,
        localFirst: this.profile.localFirst !== false,
        requireDistributedRegistry: this.profile.requireDistributedRegistry === true,
        requireDurableWorkflowStore: this.profile.requireDurableWorkflowStore === true,
        requireDurableInbox: this.profile.requireDurableInbox === true,
        requireDurableIdempotency: this.profile.requireDurableIdempotency === true,
        requireDurableDeadLetters: this.profile.requireDurableDeadLetters === true,
        minimumSigningKeyBytes: Number(this.profile.minimumSigningKeyBytes || 0),
      }),
    });
  }
}

function nonEmpty(value) {
  return typeof value === 'string' ? value.trim().length > 0 : value != null;
}

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : Number(fallback);
}

function violation(message, code, service, operation, details = null) {
  return new ContractViolationError(message, {
    code,
    service: service?.name || service || null,
    operation: operation?.name || operation || null,
    details,
  });
}

export default SemanticProfileEnforcer;
