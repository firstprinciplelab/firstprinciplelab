'use strict';

/** Read-only control-plane API used by future View/SDSPA Studio surfaces. */
export class MicroserviceStudioManager {
  constructor(options = {}) { this.manager = options.manager; this.startedAt = Date.now(); }
  async dashboard(options = {}) { const [doctor, topology] = await Promise.all([this.manager.doctor({ refresh: options.refresh }), this.manager.topology({ includeInstances: true, refresh: options.refresh })]); return { ok: doctor.ok, runtime: this.manager.health(), topology, doctor, metrics: this.manager.metrics.snapshot(), recent: this.manager.recorder.snapshot({ limit: options.limit || 200 }), workflows: this.manager.workflows.snapshot(), deadLetters: await this.manager.deadLetters.list({ limit: options.deadLetterLimit || 100 }) }; }
  services() { return this.manager.contracts.list().map((service) => service.toJSON()); }
  service(name) { return this.manager.contracts.service(name).toJSON(); }
  async instances(name, options = {}) { return (await this.manager.discovery.resolve(name, { required: false, includeDraining: true, refresh: options.refresh })).map((instance) => instance.toJSON()); }
  circuits() { return this.manager.resilience.snapshot(); }
  workflows(options = {}) { return this.manager.workflows.list(options); }
  deadLetters(options = {}) { return this.manager.deadLetters.list(options); }
  prometheus() { return this.manager.prometheus(); }
  snapshot() { return { enabled: this.manager.configuration.get('studio.enabled'), mutations: this.manager.configuration.get('studio.mutations'), startedAt: this.startedAt, services: this.manager.contracts.snapshot(), state: this.manager.state }; }
}
export default MicroserviceStudioManager;
