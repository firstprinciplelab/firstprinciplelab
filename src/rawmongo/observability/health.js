'use strict';

import { performance } from 'node:perf_hooks';
import { createOperationContext } from '../core/operation-context.js';
import { Deadline } from '../core/deadline.js';

function aggregatePools(topology, fallbackPool = null) {
  const records = [];
  for (const server of topology?.servers?.values?.() || []) {
    const snapshot = server.pool?.snapshot?.();
    if (snapshot) records.push({ server: server.address, ...snapshot });
  }
  if (!records.length && fallbackPool?.snapshot) records.push({ server: 'default', ...fallbackPool.snapshot() });
  return {
    count: records.length,
    available: records.reduce((sum, pool) => sum + Number(pool.available ?? pool.idle ?? 0), 0),
    inUse: records.reduce((sum, pool) => sum + Number(pool.inUse ?? pool.checkedOut ?? 0), 0),
    connecting: records.reduce((sum, pool) => sum + Number(pool.connecting || 0), 0),
    pending: records.reduce((sum, pool) => sum + Number(pool.pending ?? pool.waiting ?? pool.waitQueueSize ?? 0), 0),
    maxPoolSize: records.reduce((sum, pool) => sum + Number(pool.maxPoolSize || 0), 0),
    saturated: records.some((pool) => {
      const available = Number(pool.available ?? pool.idle ?? 0);
      const inUse = Number(pool.inUse ?? pool.checkedOut ?? 0);
      const connecting = Number(pool.connecting || 0);
      const maximum = Number(pool.maxPoolSize || 0);
      const waiting = Number(pool.pending ?? pool.waiting ?? pool.waitQueueSize ?? 0);
      return maximum > 0 && available === 0 && inUse + connecting >= maximum && waiting > 0;
    }),
    pools: records,
  };
}

/**
 * Layered health report. Liveness never performs I/O, readiness only selects a
 * suitable server within a bounded budget, and deep health optionally performs
 * an authenticated ping. Legacy top-level fields remain additive and stable.
 */
export async function rawMongoHealth(client, options = {}) {
  const connected = !!client?.s?.connected;
  const topology = client?.s?.topology || null;
  const defaultDb = client?.s?.defaultDb || client?.s?.parsedUri?.dbName || 'test';
  const pool = aggregatePools(topology, client?.s?.pool);
  const topologyState = topology?.state || (connected ? 'unknown' : 'absent');
  const live = !!client && client?._closing !== true && topologyState !== 'closed' && topologyState !== 'closing';
  const report = {
    ok: false,
    status: live ? 'unready' : 'down',
    connected,
    defaultDb,
    pool,
    pools: pool.pools,
    ping: null,
    error: null,
    liveness: { ok: live, state: client?._closing ? 'closing' : topologyState },
    readiness: { ok: options.readiness === false ? null : false, server: null, durationMS: null, latencyMS: null, error: null },
    deep: { checked: options.ping !== false && options.deep !== false, ok: null, ping: null, durationMS: null, latencyMS: null, error: null },
    degraded: false,
    degradedState: false,
    degradationReasons: [],
    reasons: [],
    topology: topology?.description?.toJSON?.() || null,
    capabilities: client?.capabilities?.() || null,
    checkedAt: new Date(),
  };

  if (!connected || !topology) {
    report.error = 'RawMongo client is not connected.';
    report.reasons.push('not-connected');
    return report;
  }

  if (options.readiness !== false) {
    const selectionStarted = performance.now();
    try {
      const timeoutMS = Math.max(1, Number(options.readinessTimeoutMS ?? options.timeoutMS ?? 1_000));
      const deadline = Deadline.from({ timeoutMS, signal: options.signal });
      const operation = createOperationContext(defaultDb, { ping: 1 }, {
        deadline,
        signal: deadline.signal,
        retry: false,
        retryReads: false,
        readPreference: options.readPreference || 'primaryPreferred',
      }, client.options || {});
      const server = await topology.selectServer(operation, { serverSelectionTimeoutMS: timeoutMS });
      const durationMS = performance.now() - selectionStarted;
      report.readiness = { ok: true, server: server.address, durationMS, latencyMS: durationMS, error: null };
    } catch (error) {
      const durationMS = performance.now() - selectionStarted;
      report.readiness = { ok: false, server: null, durationMS, latencyMS: durationMS, error: error?.message || String(error) };
      report.reasons.push('no-suitable-server');
    }
  }

  if (report.deep.checked) {
    const pingStarted = performance.now();
    try {
      const ping = await client.executeCommand(defaultDb, { ping: 1 }, {
        timeoutMS: Math.max(1, Number(options.deepTimeoutMS ?? options.timeoutMS ?? 2_000)),
        signal: options.signal,
        retryReads: false,
        retry: false,
        session: null,
      });
      const durationMS = performance.now() - pingStarted;
      const ok = ping?.ok === 1 || ping?.ok === true;
      report.ping = ping;
      report.deep = { checked: true, ok, ping, durationMS, latencyMS: durationMS, error: null };
      if (!ok) report.reasons.push('ping-not-ok');
    } catch (error) {
      const durationMS = performance.now() - pingStarted;
      report.deep = { checked: true, ok: false, ping: null, durationMS, latencyMS: durationMS, error: error?.message || String(error) };
      report.error = report.deep.error;
      report.reasons.push('ping-failed');
    }
  }

  if (pool.saturated) report.degradationReasons.push('pool-saturated');
  if (pool.pending > 0) report.degradationReasons.push('pool-waiters');
  if (report.topology?.compatible === false) report.degradationReasons.push('wire-version-incompatible');
  if (report.topology?.type === 'ReplicaSetNoPrimary') report.degradationReasons.push('replica-set-without-primary');
  if ((client?._openCursors?.size || 0) > Number(options.cursorWarningThreshold || 10_000)) report.degradationReasons.push('high-open-cursor-count');
  report.degraded = report.degradationReasons.length > 0;
  report.degradedState = report.degraded;
  for (const reason of report.degradationReasons) if (!report.reasons.includes(reason)) report.reasons.push(reason);

  const readinessOK = options.readiness === false || report.readiness.ok === true;
  const deepOK = !report.deep.checked || report.deep.ok === true;
  report.ok = report.liveness.ok && readinessOK && deepOK;
  report.status = report.ok ? (report.degradedState ? 'degraded' : 'healthy') : (report.liveness.ok ? 'unready' : 'down');
  return report;
}
