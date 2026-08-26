'use strict';

import { deepFreeze, redact, sha256, stableStringify } from '../support/safe.js';
import { ContractViolationError } from '../errors/MicroserviceError.js';

/** Compile a deterministic, secret-free deployment and contract manifest. */
export class MicroserviceManifestCompiler {
  constructor(options = {}) { this.manager = options.manager; this.schemaVersion = 1; }
  async compile(context = {}) {
    const manager = this.manager;
    const contractManifest = manager.contracts.manifest();
    const topology = await manager.topology({ includeInstances: true, refresh: context.refresh === true });
    const stable = {
      schema: 'rawnode.microservice.deployment-manifest/v1',
      schemaVersion: this.schemaVersion,
      packageVersion: '1.1.0',
      application: manager.configuration.get('application'),
      namespace: manager.configuration.get('namespace'),
      environment: String(context.environment || manager.app?.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development'),
      buildId: manager.configuration.get('buildId'),
      profile: manager.configuration.get('profile'),
      generatedFor: context.generatedFor || 'runtime',
      contracts: contractManifest,
      topology: redact(topology),
      transports: manager.transports.list().map((adapter) => adapter.name).sort(),
      policies: {
        discovery: manager.configuration.get('discovery.driver'),
        balancer: manager.configuration.get('clients.balancer'),
        signatures: manager.configuration.get('security.requireSignatures'),
        commandIdempotency: manager.configuration.get('idempotency.requiredForCommands'),
        contractsFrozen: manager.contracts.frozen,
      },
    };
    const fingerprint = sha256(stableStringify(stable));
    const manifest = deepFreeze({ ...stable, fingerprint });
    const bytes = Buffer.byteLength(stableStringify(manifest));
    const max = manager.configuration.get('contracts.maxManifestBytes');
    if (bytes > max) throw new ContractViolationError(`Microservice manifest exceeds ${max} bytes.`, { code: 'MICROSERVICE_MANIFEST_TOO_LARGE', details: { bytes, max } });
    return deepFreeze({ ...manifest, bytes });
  }
}
export default MicroserviceManifestCompiler;
