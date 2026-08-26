'use strict';

import { MicroserviceGenerator } from '../generation/MicroserviceGenerator.js';
import { safeResolve } from '../support/safe.js';

class BaseMicroserviceCommand {
  constructor(app) { this.app = app; }
  fabric() { const value = safeResolve(this.app, 'microservice'); if (!value) throw new Error('RawNode Microservice Fabric is unavailable.'); return value; }
  options(input = {}) { return input && typeof input === 'object' ? input : {}; }
}

export class MicroserviceListCommand extends BaseMicroserviceCommand {
  signature = 'microservice:list {--instances}'; description = 'List service contracts, operations, and optionally discovered instances.';
  async handle(input = {}) { const fabric = this.fabric(); const includeInstances = flag(input, 'instances'); const topology = await fabric.topology({ includeInstances }); return topology.services; }
}
export class MicroserviceDoctorCommand extends BaseMicroserviceCommand {
  signature = 'microservice:doctor {--refresh} {--manifest}'; description = 'Inspect contracts, discovery, transports, resilience, security, and topology.';
  async handle(input = {}) { const report = await this.fabric().doctor({ refresh: flag(input, 'refresh'), includeManifest: flag(input, 'manifest') }); if (!report.ok) process.exitCode = 1; return report; }
}
export class MicroserviceTopologyCommand extends BaseMicroserviceCommand {
  signature = 'microservice:topology {--refresh} {--no-instances}'; description = 'Build the live RawNode service dependency and instance topology.';
  handle(input = {}) { return this.fabric().topology({ refresh: flag(input, 'refresh'), includeInstances: !flag(input, 'no-instances') }); }
}
export class MicroserviceContractsCommand extends BaseMicroserviceCommand {
  signature = 'microservice:contracts'; description = 'Display the immutable service contract manifest.';
  handle() { return this.fabric().contracts.manifest(); }
}
export class MicroserviceCallCommand extends BaseMicroserviceCommand {
  signature = 'microservice:call {service} {operation} {--payload=} {--transport=} {--idempotency-key=} {--timeout=}'; description = 'Invoke a service operation through the production client fabric.';
  async handle(service, operation, input = {}) { const parsed = normalizeArgs(service, operation, input); const payload = json(parsed.options.payload, {}); const transports = parsed.options.transport ? [parsed.options.transport] : undefined; return await this.fabric().call(parsed.service, parsed.operation, payload, { transports, idempotencyKey: parsed.options['idempotency-key'], timeoutMs: parsed.options.timeout }); }
}
export class MicroserviceDrainCommand extends BaseMicroserviceCommand {
  signature = 'microservice:drain {--timeout=}'; description = 'Mark local instances draining and wait for active operations.';
  handle(input = {}) { return this.fabric().drain({ timeoutMs: input.timeout || input['--timeout'] }); }
}
export class MicroserviceMetricsCommand extends BaseMicroserviceCommand {
  signature = 'microservice:metrics {--prometheus}'; description = 'Inspect fabric metrics or emit Prometheus text format.';
  handle(input = {}) { return flag(input, 'prometheus') ? this.fabric().prometheus() : this.fabric().metrics.snapshot(); }
}
export class MicroserviceManifestCommand extends BaseMicroserviceCommand {
  signature = 'microservice:manifest {--write} {--path=}'; description = 'Compile, verify, and optionally persist the deployment manifest.';
  handle(input = {}) { return this.fabric().manifest({ write: flag(input, 'write'), path: input.path || input['--path'] }); }
}
export class MicroserviceWorkflowListCommand extends BaseMicroserviceCommand {
  signature = 'microservice:workflow:list {--state=} {--name=} {--limit=}'; description = 'List durable saga/workflow executions.';
  handle(input = {}) { return this.fabric().workflows.list({ state: input.state, name: input.name, limit: input.limit }); }
}
export class MicroserviceDeadLetterListCommand extends BaseMicroserviceCommand {
  signature = 'microservice:dead-letter:list {--service=} {--operation=} {--limit=}'; description = 'List failed durable microservice deliveries.';
  handle(input = {}) { return this.fabric().deadLetters.list({ service: input.service, operation: input.operation, limit: input.limit }); }
}
export class MicroserviceDeadLetterReplayCommand extends BaseMicroserviceCommand {
  signature = 'microservice:dead-letter:replay {id}'; description = 'Replay one dead-letter envelope through the canonical dispatcher.';
  async handle(id, input = {}) { const value = typeof id === 'object' ? id.id || id.arguments?.id : id; return await this.fabric().replayDeadLetter(value, input); }
}
export class MakeMicroserviceCommand extends BaseMicroserviceCommand {
  signature = 'make:microservice {name} {--force}'; description = 'Generate a RawNode service definition and handler class.';
  async handle(name, input = {}) { const parsed = scaffoldArgs(name, input); return await new MicroserviceGenerator({ root: this.app?.rootPath }).service(parsed.name, { force: flag(parsed.options, 'force') }); }
}
export class MakeMicroserviceContractCommand extends BaseMicroserviceCommand {
  signature = 'make:microservice-contract {name} {--service=} {--force}'; description = 'Generate a transport-independent service contract.';
  async handle(name, input = {}) { const parsed = scaffoldArgs(name, input); return await new MicroserviceGenerator({ root: this.app?.rootPath }).contract(parsed.name, { service: parsed.options.service, force: flag(parsed.options, 'force') }); }
}
export class MakeMicroserviceWorkflowCommand extends BaseMicroserviceCommand {
  signature = 'make:microservice-workflow {name} {--force}'; description = 'Generate a compensating saga/workflow definition.';
  async handle(name, input = {}) { const parsed = scaffoldArgs(name, input); return await new MicroserviceGenerator({ root: this.app?.rootPath }).workflow(parsed.name, { force: flag(parsed.options, 'force') }); }
}

export const MICROSERVICE_COMMANDS = Object.freeze([
  MicroserviceListCommand, MicroserviceDoctorCommand, MicroserviceTopologyCommand,
  MicroserviceContractsCommand, MicroserviceCallCommand, MicroserviceDrainCommand,
  MicroserviceMetricsCommand, MicroserviceManifestCommand, MicroserviceWorkflowListCommand,
  MicroserviceDeadLetterListCommand, MicroserviceDeadLetterReplayCommand,
  MakeMicroserviceCommand, MakeMicroserviceContractCommand, MakeMicroserviceWorkflowCommand,
]);

function flag(input, name) { return input?.[name] === true || input?.[`--${name}`] === true || ['1', 'true', 'yes', 'on'].includes(String(input?.[name] ?? '').toLowerCase()); }
function json(value, fallback) { if (value == null || value === '') return fallback; if (typeof value === 'object') return value; try { return JSON.parse(String(value)); } catch { throw new TypeError('The --payload option must contain valid JSON.'); } }
function normalizeArgs(service, operation, input) { if (service && typeof service === 'object') return { service: service.service || service.arguments?.service, operation: service.operation || service.arguments?.operation, options: service.options || service }; return { service, operation, options: input || {} }; }
function scaffoldArgs(name, input) { if (name && typeof name === 'object') return { name: name.name || name.arguments?.name, options: name.options || name }; return { name, options: input || {} }; }
export default MICROSERVICE_COMMANDS;
