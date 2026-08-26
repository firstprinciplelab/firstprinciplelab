'use strict';

function freezeTags(value) { return Object.freeze({ ...(value || {}) }); }
function freezeList(value) { return Object.freeze(Array.isArray(value) ? value.map(String) : []); }
function asDate(value) {
  if (value instanceof Date) return value;
  if (value == null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function serverTypeFromHello(hello = {}) {
  if (!hello || typeof hello !== 'object' || hello.ok === 0) return 'Unknown';
  if (hello.serviceId) return 'LoadBalancer';
  if (hello.msg === 'isdbgrid') return 'Mongos';
  if (hello.setName) {
    if (hello.isWritablePrimary === true || hello.ismaster === true) return 'RSPrimary';
    if (hello.secondary === true) return 'RSSecondary';
    if (hello.arbiterOnly === true) return 'RSArbiter';
    return 'RSOther';
  }
  return hello.ok === 1 ? 'Standalone' : 'Unknown';
}

export class ServerDescription {
  constructor(address, hello = null, options = {}) {
    const type = options.type || (hello ? serverTypeFromHello(hello) : 'Unknown');
    this.address = String(address);
    this.type = type;
    this.error = options.error || null;
    this.roundTripTimeMS = Number.isFinite(options.roundTripTimeMS)
      ? Math.max(0, Number(options.roundTripTimeMS))
      : Number.POSITIVE_INFINITY;
    this.lastUpdateTime = Number(options.lastUpdateTime || Date.now());
    this.lastWriteDate = asDate(hello?.lastWrite?.lastWriteDate);
    this.minWireVersion = Number(hello?.minWireVersion ?? 0);
    this.maxWireVersion = Number(hello?.maxWireVersion ?? 0);
    this.maxBsonObjectSize = Number(hello?.maxBsonObjectSize ?? 16 * 1024 * 1024);
    this.maxMessageSizeBytes = Number(hello?.maxMessageSizeBytes ?? 48 * 1024 * 1024);
    this.maxWriteBatchSize = Number(hello?.maxWriteBatchSize ?? 100_000);
    this.logicalSessionTimeoutMinutes = hello?.logicalSessionTimeoutMinutes ?? null;
    this.setName = hello?.setName || null;
    this.setVersion = hello?.setVersion ?? null;
    this.electionId = hello?.electionId ?? null;
    this.primary = hello?.primary || null;
    this.me = hello?.me || null;
    this.hosts = freezeList(hello?.hosts);
    this.passives = freezeList(hello?.passives);
    this.arbiters = freezeList(hello?.arbiters);
    this.tags = freezeTags(hello?.tags);
    this.compression = freezeList(hello?.compression);
    this.saslSupportedMechs = freezeList(hello?.saslSupportedMechs);
    this.topologyVersion = hello?.topologyVersion || null;
    this.serviceId = hello?.serviceId || null;
    this.operationCount = Math.max(0, Number(options.operationCount || 0));
    this.hello = hello ? Object.freeze({ ...hello }) : null;
    Object.freeze(this);
  }

  get selectable() {
    return !this.error && ['Standalone', 'Mongos', 'LoadBalancer', 'RSPrimary', 'RSSecondary'].includes(this.type);
  }
  get writable() { return ['Standalone', 'Mongos', 'LoadBalancer', 'RSPrimary'].includes(this.type); }
  get readable() { return this.writable || this.type === 'RSSecondary'; }
  get isDataBearing() { return this.readable; }

  allHosts() {
    return Array.from(new Set([...this.hosts, ...this.passives, ...this.arbiters, ...(this.primary ? [this.primary] : []), ...(this.me ? [this.me] : [])]));
  }

  withOperationCount(operationCount) {
    return new ServerDescription(this.address, this.hello, {
      error: this.error,
      roundTripTimeMS: this.roundTripTimeMS,
      lastUpdateTime: this.lastUpdateTime,
      operationCount,
      type: this.type,
    });
  }

  toJSON() {
    return Object.freeze({
      address: this.address,
      type: this.type,
      error: this.error ? { name: this.error.name, message: this.error.message, code: this.error.code } : null,
      roundTripTimeMS: Number.isFinite(this.roundTripTimeMS) ? this.roundTripTimeMS : null,
      lastUpdateTime: this.lastUpdateTime,
      lastWriteDate: this.lastWriteDate,
      minWireVersion: this.minWireVersion,
      maxWireVersion: this.maxWireVersion,
      logicalSessionTimeoutMinutes: this.logicalSessionTimeoutMinutes,
      setName: this.setName,
      setVersion: this.setVersion,
      electionId: this.electionId ? String(this.electionId) : null,
      primary: this.primary,
      hosts: this.hosts,
      passives: this.passives,
      arbiters: this.arbiters,
      tags: this.tags,
      compression: this.compression,
      saslSupportedMechs: this.saslSupportedMechs,
      topologyVersion: this.topologyVersion,
      serviceId: this.serviceId ? String(this.serviceId) : null,
      operationCount: this.operationCount,
    });
  }
}

export class TopologyDescription {
  constructor(type = 'Unknown', servers = new Map(), options = {}) {
    this.type = type;
    this.servers = new Map(servers);
    this.setName = options.setName || null;
    this.compatible = options.compatible !== false;
    this.compatibilityError = options.compatibilityError || null;
    this.logicalSessionTimeoutMinutes = options.logicalSessionTimeoutMinutes ?? null;
    this.commonWireVersion = options.commonWireVersion ?? null;
    this.heartbeatFrequencyMS = Number(options.heartbeatFrequencyMS || 10_000);
    this.maxSetVersion = options.maxSetVersion ?? null;
    this.maxElectionId = options.maxElectionId ?? null;
    this.stale = options.stale === true;
    Object.freeze(this);
  }

  server(address) { return this.servers.get(address) || null; }
  selectableServers() { return Array.from(this.servers.values()).filter((server) => server.selectable); }
  writableServers() { return Array.from(this.servers.values()).filter((server) => server.writable); }

  toJSON() {
    return Object.freeze({
      type: this.type,
      setName: this.setName,
      compatible: this.compatible,
      compatibilityError: this.compatibilityError,
      logicalSessionTimeoutMinutes: this.logicalSessionTimeoutMinutes,
      commonWireVersion: this.commonWireVersion,
      heartbeatFrequencyMS: this.heartbeatFrequencyMS,
      maxSetVersion: this.maxSetVersion,
      maxElectionId: this.maxElectionId ? String(this.maxElectionId) : null,
      servers: Array.from(this.servers.values(), (server) => server.toJSON()),
    });
  }
}

export function inferTopologyType(descriptions, options = {}) {
  if (options.loadBalanced === true) return 'LoadBalanced';
  if (options.directConnection === true) return 'Single';
  const values = Array.from(descriptions.values());
  if (values.some((server) => server.type === 'Mongos')) return 'Sharded';
  if (values.some((server) => server.type === 'RSPrimary')) return 'ReplicaSetWithPrimary';
  if (values.some((server) => server.setName || ['RSSecondary', 'RSArbiter', 'RSOther'].includes(server.type))) return 'ReplicaSetNoPrimary';
  if (values.length === 1 && values[0].type === 'Standalone') return 'Single';
  if (values.some((server) => server.type === 'LoadBalancer')) return 'LoadBalanced';
  return values.some((server) => server.selectable) ? 'Single' : 'Unknown';
}

export function compareElectionIds(left, right) {
  if (left == null && right == null) return 0;
  if (left == null) return -1;
  if (right == null) return 1;
  if (typeof left.compare === 'function') return left.compare(right);
  const a = String(left); const b = String(right);
  return a === b ? 0 : a > b ? 1 : -1;
}
