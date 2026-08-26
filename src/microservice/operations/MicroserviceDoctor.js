'use strict';

import { errorRecord } from '../support/safe.js';
import { RAWNODE_MICROSERVICE_VERSION } from '../version.js';

/** Production posture and semantic-guarantee inspection for the service fabric. */
export class MicroserviceDoctor {
  constructor(options = {}) { this.manager = options.manager; }

  async inspect(options = {}) {
    const checks = [];
    const add = (ok, code, message, details = null, severity = ok ? 'info' : 'error') => {
      checks.push({ ok: Boolean(ok), code, message, severity, details });
    };
    const manager = this.manager;
    const health = manager.health();
    const profile = manager.configuration.profile;
    const semantic = manager.enforcer?.snapshot?.() || null;
    const idempotency = manager.idempotency?.snapshot?.() || null;
    const inbox = manager.inbox?.snapshot?.() || null;
    const workflow = manager.workflows?.snapshot?.() || null;
    const workflowStore = workflow?.store || null;
    const deadLetters = manager.deadLetters?.snapshot?.() || null;
    const events = manager.transports?.get?.('events', { required: false })?.health?.() || null;
    const host = manager.host?.health?.() || null;

    add(
      health.contracts.serviceCount > 0 || options.allowEmpty === true,
      'MICROSERVICE_CONTRACTS',
      health.contracts.serviceCount
        ? `${health.contracts.serviceCount} service contract(s) registered.`
        : 'No microservice contracts are registered.',
      health.contracts,
      options.allowEmpty === true ? 'warning' : 'error',
    );
    add(
      health.registry?.ok !== false,
      'MICROSERVICE_REGISTRY',
      health.registry?.ok !== false
        ? `Registry driver '${health.registry?.driver || manager.configuration.get('discovery.driver')}' is healthy.`
        : 'Service registry is unhealthy.',
      health.registry,
    );
    add(
      health.transports?.ok !== false,
      'MICROSERVICE_TRANSPORTS',
      health.transports?.ok !== false
        ? 'Transport adapters are healthy.'
        : 'One or more transport adapters are unhealthy.',
      health.transports,
    );

    add(
      !profile.freezeContracts || manager.contracts?.frozen === true,
      'MICROSERVICE_CONTRACT_FREEZE',
      profile.freezeContracts
        ? manager.contracts?.frozen === true
          ? 'Service contracts are frozen after preparation as required by the active profile.'
          : 'The active profile requires frozen service contracts, but the registry remains mutable.'
        : 'The active profile permits mutable contracts.',
      { required: profile.freezeContracts === true, frozen: manager.contracts?.frozen === true },
    );

    const registryDriver = String(health.registry?.driver || manager.configuration.get('discovery.driver') || 'unknown');
    add(
      !profile.requireDistributedRegistry || !['memory', 'static'].includes(registryDriver),
      'MICROSERVICE_DISTRIBUTED_REGISTRY',
      profile.requireDistributedRegistry
        ? !['memory', 'static'].includes(registryDriver)
          ? `Distributed registry driver '${registryDriver}' satisfies the active profile.`
          : `The active profile requires distributed discovery; '${registryDriver}' is process-local or static.`
        : `Registry driver '${registryDriver}' is permitted by the active profile.`,
      { required: profile.requireDistributedRegistry === true, driver: registryDriver },
    );

    const signatureRequired = manager.enforcer?.requiresSignature?.({ remote: true }) === true;
    const signer = manager.signer?.snapshot?.() || null;
    add(
      !signatureRequired || signerConfigured(signer),
      'MICROSERVICE_SIGNATURES',
      signatureRequired
        ? signerConfigured(signer)
          ? 'Remote service envelopes are required to be signed and a signer is configured.'
          : 'The active profile rejects unsigned remote envelopes, but no signer is configured.'
        : 'Unsigned remote envelopes are permitted by the active profile.',
      { required: signatureRequired, signer },
    );

    add(
      !manager.configuration.get('idempotency.requiredForCommands') || Boolean(manager.idempotency),
      'MICROSERVICE_IDEMPOTENCY',
      manager.idempotency
        ? 'Idempotency storage is available.'
        : 'Idempotency storage is unavailable.',
      idempotency,
    );
    add(
      !manager.configuration.get('idempotency.renewPending')
        || manager.configuration.get('idempotency.renewEveryMs') < manager.configuration.get('idempotency.pendingTtlMs'),
      'MICROSERVICE_IDEMPOTENCY_LEASE',
      manager.configuration.get('idempotency.renewPending')
        ? 'Pending idempotency ownership is renewable before lease expiry.'
        : 'Pending idempotency ownership is not renewable; TTL safety is configuration-enforced.',
      {
        renewPending: manager.configuration.get('idempotency.renewPending'),
        renewEveryMs: manager.configuration.get('idempotency.renewEveryMs'),
        pendingTtlMs: manager.configuration.get('idempotency.pendingTtlMs'),
      },
    );

    add(
      !profile.requireDurableIdempotency || durable(idempotency),
      'MICROSERVICE_IDEMPOTENCY_DURABILITY',
      durable(idempotency)
        ? `Idempotency uses '${idempotency?.driver}' storage.`
        : 'The active profile requires distributed idempotency storage.',
      idempotency,
    );
    add(
      !profile.requireDurableInbox || durable(inbox),
      'MICROSERVICE_INBOX_DURABILITY',
      durable(inbox)
        ? `Inbox uses '${inbox?.driver}' storage.`
        : 'The active profile requires a durable distributed inbox.',
      inbox,
    );
    add(
      !manager.configuration.get('inbox.renewProcessing')
        || manager.configuration.get('inbox.renewEveryMs') < manager.configuration.get('inbox.processingTtlMs'),
      'MICROSERVICE_INBOX_PROCESSING_LEASE',
      manager.configuration.get('inbox.renewProcessing')
        ? 'Repeatable inbox processing ownership renews before lease expiry and uses owner/fence compare-and-set.'
        : 'Repeatable inbox processing ownership is not renewed; abandoned work becomes reclaimable only after its processing lease expires.',
      {
        renewProcessing: manager.configuration.get('inbox.renewProcessing'),
        renewEveryMs: manager.configuration.get('inbox.renewEveryMs'),
        processingTtlMs: manager.configuration.get('inbox.processingTtlMs'),
        capabilities: {
          renew: typeof manager.inbox?.renew === 'function',
        },
        snapshot: inbox,
      },
    );
    add(
      !profile.requireDurableWorkflowStore || durable(workflowStore),
      'MICROSERVICE_WORKFLOW_DURABILITY',
      durable(workflowStore)
        ? `Workflow state uses '${workflowStore?.driver}' storage.`
        : 'The active profile requires durable workflow state.',
      workflowStore,
    );
    add(
      !profile.requireDurableDeadLetters || durable(deadLetters),
      'MICROSERVICE_DEAD_LETTER_DURABILITY',
      durable(deadLetters)
        ? `Dead letters use '${deadLetters?.driver}' storage.`
        : 'The active profile requires durable dead-letter storage.',
      deadLetters,
    );

    const workflowRecoveryEnabled = manager.configuration.get('workflows.recovery.enabled') === true;
    add(
      !workflowRecoveryEnabled || (typeof manager.workflowStore?.claim === 'function' && typeof manager.workflowStore?.recoverable === 'function'),
      'MICROSERVICE_WORKFLOW_RECOVERY',
      workflowRecoveryEnabled
        ? 'Workflow crash recovery uses renewable claims and recoverable-work scanning.'
        : 'Automatic workflow recovery is disabled; explicit resume remains available.',
      workflow,
      workflowRecoveryEnabled ? 'error' : 'info',
    );

    const durableEvents = manager.configuration.get('events.durable') === true;
    add(
      !durableEvents || events?.durableCapability === true,
      'MICROSERVICE_EVENT_OUTBOX',
      durableEvents
        ? events?.durableCapability
          ? 'Durable event publication has an outbox-capable transport.'
          : 'Durable event publication is enabled without an outbox capability.'
        : 'Durable event publication is disabled.',
      events,
    );

    add(
      host?.lease?.state !== 'lost',
      'MICROSERVICE_HOST_LEASE',
      host?.lease?.state === 'lost'
        ? 'The service-host discovery lease is lost.'
        : `The service-host lease is '${host?.lease?.state || 'unstarted'}'.`,
      host?.lease || null,
      host?.lease?.state === 'degraded' ? 'warning' : 'error',
    );
    add(
      host?.drain?.drained !== false,
      'MICROSERVICE_DRAIN',
      host?.drain?.drained === false
        ? 'The most recent graceful drain timed out with active operations.'
        : 'No unresolved graceful-drain timeout is recorded.',
      host?.drain || null,
      'warning',
    );

    const promiseChecks = semanticPromiseChecks(profile, semantic);
    for (const check of promiseChecks) add(...check);

    let topology = null;
    try {
      topology = await manager.topology({
        includeInstances: true,
        refresh: options.refresh === true,
      });
      add(
        topology.ok,
        'MICROSERVICE_TOPOLOGY',
        topology.ok
          ? 'Service topology is valid.'
          : 'Service topology contains missing dependencies or cycles.',
        topology,
        topology.ok ? 'info' : 'error',
      );
    } catch (error) {
      add(false, 'MICROSERVICE_TOPOLOGY_FAILED', 'Topology inspection failed.', errorRecord(error));
    }

    let manifest = null;
    try {
      manifest = await manager.manifest();
      const validation = manager.manifests.validate(manifest);
      add(
        validation.ok,
        'MICROSERVICE_MANIFEST',
        validation.ok
          ? 'Contract and deployment manifest is valid.'
          : 'Manifest validation failed.',
        validation,
      );
    } catch (error) {
      add(false, 'MICROSERVICE_MANIFEST_FAILED', 'Manifest compilation failed.', errorRecord(error));
    }

    const errors = checks.filter((entry) => !entry.ok && entry.severity === 'error').length;
    const warnings = checks.filter((entry) => !entry.ok && entry.severity === 'warning').length;
    return {
      ok: errors === 0,
      checkedAt: new Date().toISOString(),
      version: RAWNODE_MICROSERVICE_VERSION,
      profile: manager.configuration.get('profile'),
      state: manager.state,
      semantic,
      summary: {
        total: checks.length,
        passed: checks.filter((entry) => entry.ok).length,
        errors,
        warnings,
      },
      checks,
      topology,
      manifest: options.includeManifest ? manifest : undefined,
    };
  }
}

function semanticPromiseChecks(profile, snapshot) {
  const enforced = snapshot?.enforced || {};
  const expectations = [
    ['strictContracts', 'MICROSERVICE_PROFILE_STRICT_CONTRACTS'],
    ['requireServiceVersion', 'MICROSERVICE_PROFILE_SERVICE_VERSION'],
    ['requireOperationVersion', 'MICROSERVICE_PROFILE_OPERATION_VERSION'],
    ['requireContractHash', 'MICROSERVICE_PROFILE_CONTRACT_HASH'],
    ['requireAttemptIdentity', 'MICROSERVICE_PROFILE_ATTEMPT_IDENTITY'],
    ['requireDeadlines', 'MICROSERVICE_PROFILE_DEADLINES'],
    ['requireIdempotencyForCommands', 'MICROSERVICE_PROFILE_COMMAND_IDEMPOTENCY'],
    ['failClosedDiscovery', 'MICROSERVICE_PROFILE_FAIL_CLOSED_DISCOVERY'],
    ['allowStaleDiscovery', 'MICROSERVICE_PROFILE_STALE_DISCOVERY'],
    ['failClosedSecurity', 'MICROSERVICE_PROFILE_FAIL_CLOSED_SECURITY'],
    ['retryNonIdempotent', 'MICROSERVICE_PROFILE_NON_IDEMPOTENT_RETRY'],
    ['localFirst', 'MICROSERVICE_PROFILE_LOCAL_FIRST'],
    ['requireSigningKeyAtBoot', 'MICROSERVICE_PROFILE_SIGNING_KEY_BOOT'],
  ];
  const output = [];
  for (const [property, code] of expectations) {
    if (profile[property] == null) continue;
    const actual = Boolean(enforced[property]);
    const expected = Boolean(profile[property]);
    output.push([
      actual === expected,
      code,
      actual === expected
        ? `Profile promise '${property}' is wired into runtime policy.`
        : `Profile promise '${property}' is not reflected by runtime policy.`,
      { expected, actual },
      'error',
    ]);
  }
  for (const [profileProperty, snapshotProperty, code] of [
    ['allowUnsignedLocalEnvelopes', 'allowUnsignedLocalEnvelopes', 'MICROSERVICE_PROFILE_UNSIGNED_LOCAL'],
    ['allowUnsignedRemoteEnvelopes', 'allowUnsignedRemoteEnvelopes', 'MICROSERVICE_PROFILE_UNSIGNED_REMOTE'],
    ['allowAutomaticTransportFallback', 'allowAutomaticTransportFallback', 'MICROSERVICE_PROFILE_TRANSPORT_FALLBACK'],
    ['advertiseDegradedInstances', 'advertiseDegradedInstances', 'MICROSERVICE_PROFILE_DEGRADED_ADVERTISEMENT'],
  ]) {
    const expected = profile[profileProperty] === true;
    const actual = enforced[snapshotProperty] === true;
    output.push([
      expected === actual,
      code,
      expected === actual
        ? `Profile promise '${profileProperty}' follows the active runtime policy.`
        : `Profile promise '${profileProperty}' diverges from runtime policy.`,
      { expected, actual },
      'error',
    ]);
  }
  return output;
}

function durable(snapshot) {
  return Boolean(snapshot) && !['memory', 'static'].includes(snapshot.driver);
}
function signerConfigured(snapshot) {
  return snapshot?.configured === true || Number(snapshot?.trust?.keys?.length || 0) > 0;
}

export default MicroserviceDoctor;
