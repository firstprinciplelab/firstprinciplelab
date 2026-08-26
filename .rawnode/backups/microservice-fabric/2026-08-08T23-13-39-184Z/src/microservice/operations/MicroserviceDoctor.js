'use strict';

import { errorRecord } from '../support/safe.js';

export class MicroserviceDoctor {
  constructor(options = {}) { this.manager = options.manager; }
  async inspect(options = {}) {
    const checks = [];
    const add = (ok, code, message, details = null, severity = ok ? 'info' : 'error') => checks.push({ ok, code, message, severity, details });
    const manager = this.manager;
    const health = manager.health();
    add(health.contracts.serviceCount > 0 || options.allowEmpty === true, 'MICROSERVICE_CONTRACTS', health.contracts.serviceCount ? `${health.contracts.serviceCount} service contract(s) registered.` : 'No microservice contracts are registered.', health.contracts);
    add(health.registry?.ok !== false, 'MICROSERVICE_REGISTRY', health.registry?.ok !== false ? `Registry driver '${health.registry?.driver || manager.configuration.get('discovery.driver')}' is healthy.` : 'Service registry is unhealthy.', health.registry);
    add(health.transports?.ok !== false, 'MICROSERVICE_TRANSPORTS', health.transports?.ok !== false ? 'Transport adapters are healthy.' : 'One or more transport adapters are unhealthy.', health.transports);
    add(!manager.configuration.get('security.requireSignatures') || manager.signer?.snapshot?.().configured || manager.signer?.snapshot?.().trust?.keys?.length, 'MICROSERVICE_SIGNATURES', manager.configuration.get('security.requireSignatures') ? 'Signed envelope policy is configured.' : 'Unsigned envelopes are allowed by the active profile.', manager.signer?.snapshot?.());
    add(!manager.configuration.get('idempotency.requiredForCommands') || !!manager.idempotency, 'MICROSERVICE_IDEMPOTENCY', manager.idempotency ? 'Idempotency storage is available.' : 'Idempotency storage is unavailable.', manager.idempotency?.snapshot?.());
    const profile = manager.configuration.profile;
    const idempotency = manager.idempotency?.snapshot?.() || null;
    const inbox = manager.inbox?.snapshot?.() || null;
    const workflowStore = manager.workflows?.snapshot?.().store || null;
    const deadLetters = manager.deadLetters?.snapshot?.() || null;
    add(!profile.requireDurableIdempotency || durable(idempotency), 'MICROSERVICE_IDEMPOTENCY_DURABILITY', durable(idempotency) ? `Idempotency uses '${idempotency?.driver}' storage.` : 'The active profile requires distributed idempotency storage.', idempotency);
    add(!profile.requireDurableInbox || durable(inbox), 'MICROSERVICE_INBOX_DURABILITY', durable(inbox) ? `Inbox uses '${inbox?.driver}' storage.` : 'The active profile requires a durable distributed inbox.', inbox);
    add(!profile.requireDurableWorkflowStore || durable(workflowStore), 'MICROSERVICE_WORKFLOW_DURABILITY', durable(workflowStore) ? `Workflow state uses '${workflowStore?.driver}' storage.` : 'The active profile requires durable workflow state.', workflowStore);
    add(!profile.requireDurableDeadLetters || durable(deadLetters), 'MICROSERVICE_DEAD_LETTER_DURABILITY', durable(deadLetters) ? `Dead letters use '${deadLetters?.driver}' storage.` : 'The active profile requires durable dead-letter storage.', deadLetters);
    let topology = null;
    try { topology = await manager.topology({ includeInstances: true, refresh: options.refresh === true }); add(topology.ok, 'MICROSERVICE_TOPOLOGY', topology.ok ? 'Service topology is valid.' : 'Service topology contains missing dependencies or cycles.', topology, topology.ok ? 'info' : 'error'); }
    catch (error) { add(false, 'MICROSERVICE_TOPOLOGY_FAILED', 'Topology inspection failed.', errorRecord(error)); }
    let manifest = null;
    try { manifest = await manager.manifest(); const validation = manager.manifests.validate(manifest); add(validation.ok, 'MICROSERVICE_MANIFEST', validation.ok ? 'Contract and deployment manifest is valid.' : 'Manifest validation failed.', validation); }
    catch (error) { add(false, 'MICROSERVICE_MANIFEST_FAILED', 'Manifest compilation failed.', errorRecord(error)); }
    const errors = checks.filter((entry) => !entry.ok && entry.severity === 'error').length;
    const warnings = checks.filter((entry) => !entry.ok && entry.severity === 'warning').length;
    return { ok: errors === 0, checkedAt: new Date().toISOString(), profile: manager.configuration.get('profile'), state: manager.state, summary: { total: checks.length, passed: checks.filter((entry) => entry.ok).length, errors, warnings }, checks, topology, manifest: options.includeManifest ? manifest : undefined };
  }
}
function durable(snapshot) { return !!snapshot && !['memory', 'static'].includes(snapshot.driver); }
export default MicroserviceDoctor;
