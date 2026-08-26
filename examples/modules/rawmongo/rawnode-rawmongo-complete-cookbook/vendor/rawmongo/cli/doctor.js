'use strict';

import { redactUri, redactObject } from '../utils/redact.js';
import { Migrator } from '../migration/migrator.js';

function tlsInformation(server) {
  const connections = [server?._monitorConnection, ...(server?.pool?.available || []), ...(server?.pool?.inUse || [])].filter(Boolean);
  for (const connection of connections) {
    const socket = connection.socket;
    if (!socket?.encrypted || typeof socket.getPeerCertificate !== 'function') continue;
    try {
      const certificate = socket.getPeerCertificate();
      return {
        authorized: socket.authorized,
        authorizationError: socket.authorizationError || null,
        subject: certificate?.subject || null,
        issuer: certificate?.issuer || null,
        validFrom: certificate?.valid_from || null,
        validTo: certificate?.valid_to || null,
        fingerprint256: certificate?.fingerprint256 || null,
      };
    } catch { return { authorized: socket.authorized }; }
  }
  return null;
}

export class RawMongoDoctorCommand {
  constructor(clientOrResolver = null, options = {}) {
    this.signature = 'mongo:doctor';
    this.description = 'Inspect RawMongo topology, pools, capabilities, sessions, cursors, TLS, metrics, migrations and health.';
    this.boot = 'application';
    this.invocation = 'object-io';
    this.processMode = 'finite';
    this.allowTransportStart = false;
    this.allowTransportAutoStart = false;
    this.allowBackgroundStart = false;
    this.allowBackgroundAutoStart = false;
    this.requires = [];
    this.optional = ['logger'];
    this.clientOrResolver = clientOrResolver;
    this.options = options;
  }

  async resolveClient() {
    if (typeof this.clientOrResolver === 'function') return this.clientOrResolver();
    if (this.clientOrResolver?.resolve) {
      for (const key of ['mongoClient','database.client','rawmongo','mongo']) {
        try { const value = this.clientOrResolver.resolve(key); if (value) return value; } catch {}
      }
    }
    return this.clientOrResolver;
  }

  async handle(args = {}, io = console) {
    const client = await this.resolveClient();
    if (!client) throw new Error('RawMongoDoctorCommand: no client available.');
    const options = { ...this.options, ...args };
    const health = typeof client.health === 'function'
      ? await client.health({ ping: options.ping !== false, timeoutMS: options.timeoutMS })
      : { ok: false, error: 'health() unavailable' };
    const diagnostics = typeof client.diagnostics === 'function' ? client.diagnostics() : null;
    const topology = client.topology;
    const servers = Array.from(topology?.servers?.values?.() || [], (server) => ({
      address: server.address,
      state: server.state,
      type: server.description.type,
      writable: server.description.writable,
      readable: server.description.readable,
      roundTripTimeMS: Number.isFinite(server.description.roundTripTimeMS) ? server.description.roundTripTimeMS : null,
      minWireVersion: server.description.minWireVersion,
      maxWireVersion: server.description.maxWireVersion,
      tags: server.description.tags,
      lastWriteDate: server.description.lastWriteDate,
      pool: server.pool.snapshot(),
      monitor: server._monitorConnection?.snapshot?.() || null,
      tls: tlsInformation(server),
      error: server.description.error ? { name: server.description.error.name, message: server.description.error.message, code: server.description.error.code } : null,
    }));

    let migrations = null;
    if (options.migrations === true || options.migrationsPath) {
      try {
        const migrator = options.migrator || new Migrator(client, {
          dbName: options.dbName || client.s?.defaultDb,
          path: options.migrationsPath,
          logger: { info() {}, warn() {}, debug() {} },
        });
        migrations = {
          status: await migrator.status(),
          lock: await migrator.lockRepo().findOne({ name: migrator.lockName }).catch(() => null),
        };
      } catch (error) { migrations = { error: error?.message || String(error) }; }
    }

    const certificateWarnings = servers.flatMap((server) => {
      const validTo = server.tls?.validTo ? new Date(server.tls.validTo) : null;
      return validTo && validTo.getTime() - Date.now() < 30 * 24 * 60 * 60 * 1000
        ? [{ server: server.address, warning: 'TLS certificate expires within 30 days.', validTo }]
        : [];
    });

    const result = {
      ok: !!health.ok && certificateWarnings.length === 0,
      uri: redactUri(client.url),
      profile: client.options?.profile || 'compat',
      health,
      capabilities: client.capabilities?.() || null,
      topology: topology?.description?.toJSON?.() || null,
      servers,
      sessions: {
        active: client._activeSessions?.size || 0,
        pool: client._sessionPool?.snapshot?.() || null,
      },
      cursors: {
        open: client._openCursors?.size || 0,
        items: Array.from(client._openCursors || [], (cursor) => cursor.snapshot?.() || {
          namespace: cursor.namespace,
          state: cursor.state || null,
          closed: typeof cursor.isClosed === 'function' ? cursor.isClosed() : cursor.closed === true,
          cursorId: cursor.id != null ? String(cursor.id) : cursor.cursorId != null ? String(cursor.cursorId) : null,
        }).slice(0, Number(options.cursorLimit || 100)),
      },
      queryCache: client.queryCache?.snapshot?.() || null,
      resources: client.resourceBudgets?.snapshot?.() || diagnostics?.resources || null,
      commandDescriptors: client.commandDescriptors?.snapshot?.() || diagnostics?.commandDescriptors || null,
      tracing: client.tracer?.snapshot?.() || diagnostics?.tracing || null,
      flightRecorder: client.flightRecorder?.snapshot?.({ limit: Number(options.flightLimit || 50) }) || null,
      startup: client.startup?.() || diagnostics?.startup || null,
      metrics: typeof client.metrics === 'function' ? client.metrics() : null,
      migrations,
      warnings: [...(health.degraded || []), ...certificateWarnings],
      diagnostics: redactObject(diagnostics),
      generatedAt: new Date(),
    };
    if (io && typeof io.log === 'function' && options.quiet !== true) io.log(JSON.stringify(result, null, 2));
    return result;
  }
}
