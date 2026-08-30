'use strict';

import defaultConfig from '#configs/notifications.js';
import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { getWorkflowRuntime } from '#app/Workflow/WorkflowRuntime.js';
import { getResearchWorkflowRuntime } from '#app/Research/Runtime/ResearchWorkflowRuntime.js';
import { getRawNodeReleaseWorkflowRuntime } from '#app/Technologies/RawNode/Workflow/Runtime/RawNodeReleaseWorkflowRuntime.js';
import MemoryNotificationRepository from '../Persistence/MemoryNotificationRepository.js';
import RawMongoNotificationRepository from '../Persistence/RawMongoNotificationRepository.js';
import NotificationRecipientResolver from '../Recipients/NotificationRecipientResolver.js';
import createDefaultNotificationPolicies from '../Policies/DefaultNotificationPolicies.js';
import NotificationChannelRegistry from '../Channels/NotificationChannelRegistry.js';
import InAppNotificationChannel from '../Channels/InAppNotificationChannel.js';
import EventNotificationChannel from '../Channels/EventNotificationChannel.js';
import MailNotificationChannel from '../Channels/MailNotificationChannel.js';
import NotificationDeliveryService from '../Services/NotificationDeliveryService.js';
import RoleAwareWorkQueueService from '../Services/RoleAwareWorkQueueService.js';
import NotificationApplicationService from '../Services/NotificationApplicationService.js';
import NotificationOperationsService from '../Operations/NotificationOperationsService.js';
import NotificationCsrf from '../Security/NotificationCsrf.js';
import OutboxSourceRegistry from '../Outbox/OutboxSourceRegistry.js';
import WorkflowOutboxSource from '../Outbox/WorkflowOutboxSource.js';
import IdentityOutboxSource from '../Outbox/IdentityOutboxSource.js';
import OutboxWorker from '../Outbox/OutboxWorker.js';
import { NotificationConfigurationError } from '../Errors/NotificationErrors.js';

const RUNTIME_KEY = Symbol.for('FirstPrincipleLab.Notifications.Runtime');
const OBJECT_IDS = new WeakMap();
let objectSequence = 0;

export async function bootNotificationRuntime(options = {}) {
  const existing = globalThis[RUNTIME_KEY];
  if (existing && !options.force) return existing;

  const config = mergeConfig(options.config || {});
  if (config.enabled === false) throw new NotificationConfigurationError('First Principle Lab Notifications are disabled.');
  if (config.production && config.driver === 'memory') throw new NotificationConfigurationError('Memory notification persistence is forbidden in production.');

  const institutional = options.institutional || await getInstitutionalRuntime({ request: options.request, ...options });
  const publication = options.publication || options.workflow || getWorkflowRuntime({ database: institutional.bindings.database });
  const research = options.research || options.researchWorkflow || getResearchWorkflowRuntime({ database: institutional.bindings.database });
  const rawnode = options.rawnode || options.rawNodeReleaseWorkflow || getRawNodeReleaseWorkflowRuntime({ database: institutional.bindings.database });
  const database = options.database || institutional.bindings.database;
  const app = options.app || institutional.bindings.app || options.request?.app || null;
  const events = options.events || resolve(app, ['events', 'eventFabric', 'event-fabric']);
  const mail = options.mail || resolve(app, ['mail', 'mailer', 'mail.manager']);

  const repository = options.repository || (config.driver === 'rawmongo'
    ? new RawMongoNotificationRepository(database, { collections: config.collections, requireTransactions: config.persistence.requireTransactions })
    : new MemoryNotificationRepository());
  const recipients = options.recipients || new NotificationRecipientResolver({ identityRepository: institutional.repository });
  const policies = options.policies || createDefaultNotificationPolicies();
  const channels = options.channels || new NotificationChannelRegistry();
  if (!channels.get('in-app')) channels.register(new InAppNotificationChannel({ repository }));
  if (!channels.get('events')) channels.register(new EventNotificationChannel({ events }));
  if (!channels.get('mail')) channels.register(new MailNotificationChannel({
    mail,
    enabled: config.channels.mail.enabled,
    required: config.channels.mail.required,
    from: config.channels.mail.from,
  }));

  const delivery = options.delivery || new NotificationDeliveryService({ repository, policies, recipients, channels, config, clock: options.clock });
  const sources = options.sources || buildSources({ institutional, publication, research, rawnode, config });
  const worker = options.worker || new OutboxWorker({ sources, delivery, config: config.worker, clock: options.clock, healthRepository: repository });
  const queue = options.queue || new RoleAwareWorkQueueService({ publication, research, rawnode, notifications: repository });
  const csrf = options.csrf || new NotificationCsrf({ ...config.csrf, production: config.production });
  const service = options.service || new NotificationApplicationService({ repository, queue, worker, csrf, config, clock: options.clock });
  const operations = options.operations || new NotificationOperationsService({
    sources, repository, worker, csrf, events, config: config.operations, clock: options.clock,
  });

  const runtime = Object.freeze({
    config, institutional, publication, research, rawnode, repository, recipients,
    policies, channels, delivery, sources, worker, queue, csrf, service, operations,
    async snapshot() {
      return Object.freeze({
        enabled: config.enabled,
        driver: repository.name || config.driver,
        production: config.production,
        repository: await repository.diagnostics(),
        worker: await worker.diagnostics(),
        operations: await operations.health({ id: 'runtime-snapshot', isOwner: true, assertAuthenticated() {}, can() { return true; }, hasRole() { return true; } }),
        policies: policies.snapshot(),
        channels: channels.snapshot(),
        sources: sources.snapshot(),
      });
    },
  });
  globalThis[RUNTIME_KEY] = runtime;
  if (options.startWorker === true || config.worker.autostart === true) await worker.start();
  return runtime;
}

export async function getNotificationRuntime(options = {}) {
  return globalThis[RUNTIME_KEY] || bootNotificationRuntime(options);
}

export async function resetNotificationRuntime() {
  const existing = globalThis[RUNTIME_KEY] || null;
  if (existing?.worker) await existing.worker.stop('notification-runtime-reset');
  delete globalThis[RUNTIME_KEY];
  return existing;
}

function buildSources({ institutional, publication, research, rawnode, config }) {
  const registry = new OutboxSourceRegistry();
  const seen = new Set();
  for (const [name, runtime] of [['publication', publication], ['research', research], ['rawnode', rawnode]]) {
    const repository = runtime?.repository;
    if (!repository) continue;
    const key = repositoryKey(repository);
    if (seen.has(key)) continue;
    seen.add(key);
    registry.register(new WorkflowOutboxSource({ id: `workflow-${name}`, repository, leaseMs: config.worker.leaseMs }));
  }
  registry.register(new IdentityOutboxSource({ id: 'identity', repository: institutional.repository, leaseMs: config.worker.leaseMs }));
  return registry;
}

function repositoryKey(repository) {
  if (repository.name !== 'rawmongo') return `memory:${objectId(repository)}`;
  return `rawmongo:${objectId(repository.database)}:${repository.collections?.outbox || 'workflow_outbox'}`;
}
function objectId(value) {
  if (!value || typeof value !== 'object') return String(value);
  if (!OBJECT_IDS.has(value)) OBJECT_IDS.set(value, ++objectSequence);
  return OBJECT_IDS.get(value);
}
function resolve(app, names) {
  for (const name of names) {
    try {
      const direct = app?.[name];
      const value = typeof direct === 'function' ? direct.call(app) : direct;
      if (value) return value;
    } catch {}
    for (const target of [app, app?.container, app?.services]) {
      for (const method of ['make', 'resolve', 'get']) {
        try { const value = target?.[method]?.(name); if (value) return value; } catch {}
      }
    }
  }
  return null;
}
function mergeConfig(input) {
  return Object.freeze({
    ...defaultConfig,
    ...input,
    worker: Object.freeze({
      ...defaultConfig.worker,
      ...(input.worker || {}),
      retry: Object.freeze({ ...defaultConfig.worker.retry, ...(input.worker?.retry || {}) }),
      health: Object.freeze({ ...defaultConfig.worker.health, ...(input.worker?.health || {}) }),
    }),
    channels: Object.freeze({
      ...defaultConfig.channels,
      ...(input.channels || {}),
      inApp: Object.freeze({ ...defaultConfig.channels.inApp, ...(input.channels?.inApp || {}) }),
      events: Object.freeze({ ...defaultConfig.channels.events, ...(input.channels?.events || {}) }),
      mail: Object.freeze({ ...defaultConfig.channels.mail, ...(input.channels?.mail || {}) }),
    }),
    csrf: Object.freeze({ ...defaultConfig.csrf, ...(input.csrf || {}) }),
    persistence: Object.freeze({ ...defaultConfig.persistence, ...(input.persistence || {}) }),
    workspace: Object.freeze({ ...defaultConfig.workspace, ...(input.workspace || {}) }),
    operations: Object.freeze({
      ...defaultConfig.operations,
      ...(input.operations || {}),
      replay: Object.freeze({ ...defaultConfig.operations.replay, ...(input.operations?.replay || {}) }),
      health: Object.freeze({
        ...defaultConfig.operations.health,
        ...(input.operations?.health || {}),
        alerts: Object.freeze({ ...defaultConfig.operations.health.alerts, ...(input.operations?.health?.alerts || {}) }),
      }),
      retention: Object.freeze({ ...defaultConfig.operations.retention, ...(input.operations?.retention || {}) }),
    }),
    collections: Object.freeze({ ...defaultConfig.collections, ...(input.collections || {}) }),
  });
}

export default getNotificationRuntime;
