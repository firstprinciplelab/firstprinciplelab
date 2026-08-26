'use strict';

import { ServiceInstance } from '../registry/ServiceInstance.js';
import { deepMerge, errorRecord, randomId } from '../support/safe.js';

const HOST_STATES = Object.freeze({
  IDLE: 'idle',
  STARTING: 'starting',
  READY: 'ready',
  DEGRADED: 'degraded',
  DRAINING: 'draining',
  DRAIN_TIMEOUT: 'drain-timeout',
  CLOSING: 'closing',
  CLOSED: 'closed',
  FAILED: 'failed',
});

export class ServiceHost {
  constructor(options = {}) {
    this.contracts = options.contracts;
    this.dispatcher = options.dispatcher;
    this.registry = options.registry;
    this.configuration = options.configuration;
    this.httpBridge = options.httpBridge || null;
    this.protocolBridge = options.protocolBridge || null;
    this.events = options.events || null;
    this.instanceId = options.instanceId
      || this.configuration.get('instanceId')
      || `node-${process.pid}-${randomId('instance')}`;
    this.services = new Map();
    this.instances = new Map();
    this.renewTimer = null;
    this.state = HOST_STATES.IDLE;
    this.startedAt = 0;
    this.closed = false;
    this.leaseHealthy = true;
    this.leaseState = 'healthy';
    this.consecutiveRenewalFailures = 0;
    this.lastLeaseError = null;
    this.lastDrain = null;
    this._drainPromise = null;
    this._closePromise = null;
    this.stats = {
      registered: 0,
      renewals: 0,
      renewalFailures: 0,
      leaseWarnings: 0,
      leaseLosses: 0,
      leaseRecoveries: 0,
      drainAttempts: 0,
      drainTimeouts: 0,
      deregistered: 0,
      deregistrationFailures: 0,
    };
  }

  register(definition, handlers, options = {}) {
    const service = this.contracts.register(definition, {
      replace: options.replace,
      compatibility: options.compatibility,
    });
    this.dispatcher.register(service, handlers, options);
    this.services.set(service.name, { definition: service, handlers, options });
    return service;
  }

  attach(options = {}) {
    if (options.httpRouter) this.httpBridge?.attach(options.httpRouter);
    if (options.tcpRouter) this.protocolBridge?.attachTcp(options.tcpRouter);
    if (options.wsRouter) this.protocolBridge?.attachWs(options.wsRouter);
    if (options.udpRouter) this.protocolBridge?.attachUdp(options.udpRouter);
    return this;
  }

  async start(options = {}) {
    if (this.state === HOST_STATES.READY) return this;
    if (this.closed) throw stateError('Microservice host is closed.', 'MICROSERVICE_HOST_CLOSED');

    this.state = HOST_STATES.STARTING;
    this.startedAt ||= Date.now();
    try {
      if (this.configuration.get('registration.enabled', true)) {
        for (const { definition } of this.services.values()) {
          await this.registerInstance(definition, options);
        }
      }
      this.leaseHealthy = true;
      this.leaseState = 'healthy';
      this.consecutiveRenewalFailures = 0;
      this.lastLeaseError = null;
      this.scheduleRenewal();
      this.state = HOST_STATES.READY;
      emit(this.events, 'microservice:host:ready', {
        instanceId: this.instanceId,
        services: [...this.services.keys()],
      });
      return this;
    } catch (error) {
      this.state = HOST_STATES.FAILED;
      this.leaseHealthy = false;
      this.lastLeaseError = errorRecord(error);
      emit(this.events, 'microservice:host:failed', {
        instanceId: this.instanceId,
        error: this.lastLeaseError,
      });
      throw error;
    }
  }

  async registerInstance(definition, options = {}) {
    const registration = this.configuration.get('registration', {});
    const inferred = inferEndpoints(definition);
    const endpoints = deepMerge(
      inferred,
      registration.endpoints || {},
      definition.endpoints || {},
      { local: { inProcess: true } },
    );
    const state = options.state || registration.state || 'ready';
    if (
      state === 'degraded'
      && this.configuration.profile.advertiseDegradedInstances === false
    ) {
      throw stateError(
        `Profile '${this.configuration.profile.name}' forbids degraded instance advertisement.`,
        'MICROSERVICE_DEGRADED_ADVERTISEMENT_FORBIDDEN',
      );
    }

    const instance = new ServiceInstance({
      service: definition.name,
      instanceId: `${this.instanceId}:${definition.name}`,
      version: definition.version,
      contractHash: definition.contractHash,
      buildId: definition.buildId || this.configuration.get('buildId'),
      state,
      namespace: this.configuration.get('namespace', 'default'),
      zone: registration.zone,
      region: registration.region,
      weight: registration.weight,
      endpoints,
      capabilities: definition.capabilities,
      tags: [...definition.tags, ...(registration.tags || [])],
      metadata: {
        ...registration.metadata,
        local: true,
        events: !!endpoints.events,
        application: this.configuration.get('application'),
      },
    });
    const leased = await this.registry.register(instance, {
      ttlMs: this.configuration.get('discovery.leaseTtlMs'),
    });
    this.instances.set(definition.name, leased);
    this.stats.registered++;
    return leased;
  }

  scheduleRenewal() {
    if (this.renewTimer) clearInterval(this.renewTimer);
    this.renewTimer = null;
    if (!this.instances.size || this.closed) return;
    const every = this.configuration.get('discovery.renewEveryMs', 10_000);
    this.renewTimer = setInterval(() => {
      void this.renew().catch(() => {});
    }, every);
    this.renewTimer.unref?.();
  }

  async renew(patch = {}) {
    if (this.closed || this.state === HOST_STATES.CLOSING) {
      return { ok: false, renewed: 0, failed: 0, skipped: true };
    }

    let renewed = 0;
    const failures = [];
    const advertisedState = patch.state || this.advertisedState();

    for (const [service, instance] of this.instances) {
      try {
        const next = await this.registry.renew(
          service,
          instance.instanceId,
          { state: advertisedState, ...patch },
          { ttlMs: this.configuration.get('discovery.leaseTtlMs') },
        );
        if (!next) {
          throw stateError(
            'The service registry did not renew the instance lease.',
            'MICROSERVICE_LEASE_NOT_RENEWED',
          );
        }
        this.instances.set(service, next);
        this.stats.renewals++;
        renewed++;
      } catch (error) {
        const record = {
          service,
          instanceId: instance.instanceId,
          ...errorRecord(error),
        };
        failures.push(record);
        this.stats.renewalFailures++;
        emit(this.events, 'microservice:lease:failed', record);
      }
    }

    if (failures.length) {
      this.consecutiveRenewalFailures++;
      this.lastLeaseError = failures.at(-1);
      const maximum = this.configuration.get('discovery.maxRenewalFailures', 2);
      const lost = this.consecutiveRenewalFailures >= maximum;
      this.leaseHealthy = !lost;
      this.leaseState = lost ? 'lost' : 'degraded';
      if (lost) {
        this.stats.leaseLosses++;
        if (this.state === HOST_STATES.READY) this.state = HOST_STATES.DEGRADED;
        emit(this.events, 'microservice:host:lease-lost', {
          instanceId: this.instanceId,
          renewed,
          failures,
          consecutiveFailures: this.consecutiveRenewalFailures,
          maximum,
        });
      } else {
        this.stats.leaseWarnings++;
        emit(this.events, 'microservice:host:lease-degraded', {
          instanceId: this.instanceId,
          renewed,
          failures,
          consecutiveFailures: this.consecutiveRenewalFailures,
          maximum,
        });
      }
    } else if (this.consecutiveRenewalFailures > 0 || !this.leaseHealthy) {
      const previous = this.leaseState;
      this.leaseHealthy = true;
      this.leaseState = 'healthy';
      this.consecutiveRenewalFailures = 0;
      this.lastLeaseError = null;
      this.stats.leaseRecoveries++;
      if (this.state === HOST_STATES.DEGRADED) this.state = HOST_STATES.READY;
      emit(this.events, 'microservice:host:lease-recovered', {
        instanceId: this.instanceId,
        renewed,
        previous,
      });
    }

    return {
      ok: failures.length === 0,
      renewed,
      failed: failures.length,
      failures,
      state: this.state,
    };
  }

  advertisedState() {
    if (
      this.state === HOST_STATES.DRAINING
      || this.state === HOST_STATES.DRAIN_TIMEOUT
      || this.state === HOST_STATES.CLOSING
    ) return 'draining';
    if (
      this.state === HOST_STATES.DEGRADED
      && this.configuration.profile.advertiseDegradedInstances
    ) return 'degraded';
    return 'ready';
  }

  beginDrain(options = {}) {
    if (this._drainPromise) return this._drainPromise;
    if (this.closed) {
      return Promise.resolve({
        ok: true,
        drained: true,
        state: HOST_STATES.CLOSED,
        active: 0,
        alreadyClosed: true,
      });
    }

    this._drainPromise = this._beginDrain(options).finally(() => {
      this._drainPromise = null;
    });
    return this._drainPromise;
  }

  async _beginDrain(options = {}) {
    const startedAt = Date.now();
    const timeoutMs = Number(
      options.timeoutMs ?? this.configuration.get('shutdown.drainTimeoutMs', 15_000),
    );
    this.stats.drainAttempts++;
    this.state = HOST_STATES.DRAINING;
    this.dispatcher.beginDrain();

    const lease = await this.renew({ state: 'draining' });
    const drained = await this.dispatcher.waitForIdle(timeoutMs, {
      signal: options.signal,
      ref: options.ref !== false,
    });
    const result = {
      ok: drained,
      drained,
      leaseAdvertised: lease.ok,
      timeoutMs,
      durationMs: Date.now() - startedAt,
      active: this.dispatcher.health().active,
      state: drained ? HOST_STATES.DRAINING : HOST_STATES.DRAIN_TIMEOUT,
    };
    this.lastDrain = result;

    if (drained) {
      this.state = HOST_STATES.DRAINING;
      emit(this.events, 'microservice:host:drained', {
        instanceId: this.instanceId,
        ...result,
      });
    } else {
      this.state = HOST_STATES.DRAIN_TIMEOUT;
      this.stats.drainTimeouts++;
      emit(this.events, 'microservice:host:drain-timeout', {
        instanceId: this.instanceId,
        ...result,
      });
    }
    return result;
  }

  health() {
    const dispatcher = this.dispatcher.health();
    const live = !this.closed && this.state !== HOST_STATES.FAILED;
    const ready = this.state === HOST_STATES.READY
      && this.leaseHealthy
      && dispatcher.ready === true;
    return {
      ok: live && this.leaseHealthy && this.state !== HOST_STATES.DRAIN_TIMEOUT,
      ready,
      live,
      state: this.state,
      instanceId: this.instanceId,
      lease: {
        healthy: this.leaseHealthy,
        state: this.leaseState,
        consecutiveRenewalFailures: this.consecutiveRenewalFailures,
        maxRenewalFailures: this.configuration.get('discovery.maxRenewalFailures', 2),
        lastError: this.lastLeaseError,
      },
      drain: this.lastDrain,
      services: [...this.services.keys()],
      instances: Object.fromEntries(
        [...this.instances].map(([service, instance]) => [service, instance.toJSON()]),
      ),
      dispatcher,
      bridges: {
        http: this.httpBridge?.health?.() || null,
        protocols: this.protocolBridge?.health?.() || null,
      },
      stats: { ...this.stats },
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
    };
  }

  snapshot() { return this.health(); }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close(options = {}) {
    if (this.closed) return this.health();
    const drain = await this.beginDrain(options).catch((error) => ({
      ok: false,
      drained: false,
      error: errorRecord(error),
    }));
    this.state = HOST_STATES.CLOSING;
    if (this.renewTimer) clearInterval(this.renewTimer);
    this.renewTimer = null;

    const deregistrationFailures = [];
    for (const [service, instance] of this.instances) {
      try {
        if (await this.registry.deregister(service, instance.instanceId)) {
          this.stats.deregistered++;
        }
      } catch (error) {
        this.stats.deregistrationFailures++;
        deregistrationFailures.push({
          service,
          instanceId: instance.instanceId,
          ...errorRecord(error),
        });
      }
    }
    this.instances.clear();

    await this.httpBridge?.close?.();
    await this.protocolBridge?.close?.();
    this.state = HOST_STATES.CLOSED;
    this.closed = true;
    emit(this.events, 'microservice:host:closed', {
      instanceId: this.instanceId,
      drain,
      deregistrationFailures,
    });
    return this.health();
  }
}

function inferEndpoints(definition) {
  const endpoints = {};
  for (const operation of definition?.operations?.values?.() || []) {
    if (operation.transports?.includes?.('events')) endpoints.events ||= {};
  }
  return endpoints;
}
function emit(events, name, payload) {
  try {
    if (typeof events?.dispatch === 'function') events.dispatch(name, payload);
    else events?.emit?.(name, payload);
  } catch {}
}
function stateError(message, code) {
  return Object.assign(new Error(message), { code });
}

export { HOST_STATES };
export default ServiceHost;
