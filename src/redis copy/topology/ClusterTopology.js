'use strict';
// src/redis/topology/ClusterTopology.js
import { RedisTopologyError } from '../public/errors.js';
import { endpointId, mapEndpoint, textValue } from './Endpoint.js';

const SLOT_COUNT = 16_384;

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeNodeArray(raw, role, mapper, context = {}) {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const announced = { host: textValue(raw[0]), port: number(raw[1], 6379) };
  const nodeId = raw[2] == null ? endpointId(announced) : textValue(raw[2]);
  const endpoint = mapEndpoint(announced, mapper, { ...context, nodeId, role, announced });
  return {
    id: nodeId || endpointId(endpoint),
    endpoint,
    announced,
    role,
    masterId: role === 'replica' ? context.masterId : null,
    health: 'online',
    metadata: raw.slice(3),
  };
}

function objectFromMap(value) {
  if (value instanceof Map) {
    const out = Object.create(null);
    for (const [key, item] of value) out[textValue(key)] = item;
    return out;
  }
  return value && typeof value === 'object' ? value : Object.create(null);
}

function parseShardNode(raw, mapper) {
  const node = objectFromMap(raw);
  const role = textValue(node.role || node.type).toLowerCase() === 'replica' ? 'replica' : 'master';
  const id = textValue(node.id || node.node_id || '');
  const announced = {
    host: textValue(node.endpoint || node.hostname || node.ip || node.host),
    port: number(node.port, 6379),
  };
  if (!announced.host || announced.host === '?') return null;
  const endpoint = mapEndpoint(announced, mapper, {
    nodeId: id,
    role,
    announcedHostname: textValue(node.hostname || ''),
    announced,
  });
  return {
    id: id || endpointId(endpoint),
    endpoint,
    announced,
    role,
    masterId: textValue(node.master || node.master_id || '') || null,
    health: textValue(node.health || 'online'),
    replicationOffset: number(node['replication-offset'] ?? node.replication_offset, 0),
  };
}

export class ClusterTopology {
  constructor(options = {}) {
    this.generation = Number(options.generation || 0);
    this.createdAt = Number(options.createdAt || Date.now());
    this.source = options.source || 'unknown';
    this.slots = options.slots || new Array(SLOT_COUNT).fill(null);
    this.nodes = options.nodes || new Map();
    this.complete = options.complete === true;
    this.coveredSlots = Number(options.coveredSlots || 0);
    this.errors = Array.isArray(options.errors) ? options.errors : [];
  }

  static fromSlots(reply, options = {}) {
    if (!Array.isArray(reply)) throw new RedisTopologyError('CLUSTER SLOTS returned a non-array reply.', { code: 'REDIS_CLUSTER_TOPOLOGY_INVALID' });
    const slots = new Array(SLOT_COUNT).fill(null);
    const nodes = new Map();
    const errors = [];
    let covered = 0;

    for (let rangeIndex = 0; rangeIndex < reply.length; rangeIndex++) {
      const range = reply[rangeIndex];
      if (!Array.isArray(range) || range.length < 3) {
        errors.push({ rangeIndex, reason: 'range-shape' });
        continue;
      }
      const start = number(range[0], -1);
      const end = number(range[1], -1);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end >= SLOT_COUNT || start > end) {
        errors.push({ rangeIndex, reason: 'range-bounds', start, end });
        continue;
      }
      const master = normalizeNodeArray(range[2], 'master', options.mapEndpoint, { rangeIndex });
      if (!master) {
        errors.push({ rangeIndex, reason: 'master-shape' });
        continue;
      }
      nodes.set(master.id, master);
      const replicas = [];
      for (let i = 3; i < range.length; i++) {
        const replica = normalizeNodeArray(range[i], 'replica', options.mapEndpoint, { rangeIndex, masterId: master.id });
        if (!replica) continue;
        nodes.set(replica.id, replica);
        replicas.push(replica.id);
      }
      for (let slot = start; slot <= end; slot++) {
        if (!slots[slot]) covered++;
        slots[slot] = Object.freeze({ master: master.id, replicas: Object.freeze(replicas.slice()), start, end });
      }
    }

    const topology = new ClusterTopology({
      generation: options.generation || 1,
      source: 'CLUSTER SLOTS',
      slots,
      nodes,
      complete: covered === SLOT_COUNT,
      coveredSlots: covered,
      errors,
    });
    topology.assertUsable(options);
    return topology;
  }

  static fromShards(reply, options = {}) {
    if (!Array.isArray(reply)) throw new RedisTopologyError('CLUSTER SHARDS returned a non-array reply.', { code: 'REDIS_CLUSTER_TOPOLOGY_INVALID' });
    const slots = new Array(SLOT_COUNT).fill(null);
    const nodes = new Map();
    const errors = [];
    let covered = 0;

    for (let shardIndex = 0; shardIndex < reply.length; shardIndex++) {
      const shard = objectFromMap(reply[shardIndex]);
      const rawSlots = Array.isArray(shard.slots) ? shard.slots : [];
      const rawNodes = Array.isArray(shard.nodes) ? shard.nodes : [];
      const parsedNodes = rawNodes.map((raw) => parseShardNode(raw, options.mapEndpoint)).filter(Boolean);
      const master = parsedNodes.find((node) => node.role === 'master');
      if (!master) {
        errors.push({ shardIndex, reason: 'master-missing' });
        continue;
      }
      const replicas = parsedNodes.filter((node) => node.role === 'replica').map((node) => node.id);
      for (const node of parsedNodes) {
        if (node.role === 'replica' && !node.masterId) node.masterId = master.id;
        nodes.set(node.id, node);
      }

      for (let i = 0; i + 1 < rawSlots.length; i += 2) {
        const start = number(rawSlots[i], -1);
        const end = number(rawSlots[i + 1], -1);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end >= SLOT_COUNT || start > end) {
          errors.push({ shardIndex, reason: 'range-bounds', start, end });
          continue;
        }
        for (let slot = start; slot <= end; slot++) {
          if (!slots[slot]) covered++;
          slots[slot] = Object.freeze({ master: master.id, replicas: Object.freeze(replicas.slice()), start, end });
        }
      }
    }

    const topology = new ClusterTopology({
      generation: options.generation || 1,
      source: 'CLUSTER SHARDS',
      slots,
      nodes,
      complete: covered === SLOT_COUNT,
      coveredSlots: covered,
      errors,
    });
    topology.assertUsable(options);
    return topology;
  }

  assertUsable(options = {}) {
    const minimum = Number(options.minimumCoveredSlots ?? 1);
    if (this.coveredSlots < minimum || this.nodes.size === 0) {
      throw new RedisTopologyError('Redis Cluster topology did not contain a usable master/slot mapping.', {
        code: 'REDIS_CLUSTER_TOPOLOGY_UNUSABLE',
        details: this.snapshot(),
      });
    }
    if (options.requireFullCoverage === true && !this.complete) {
      throw new RedisTopologyError(`Redis Cluster topology covers ${this.coveredSlots}/${SLOT_COUNT} slots.`, {
        code: 'REDIS_CLUSTER_TOPOLOGY_INCOMPLETE',
        details: this.snapshot(),
      });
    }
    return this;
  }

  route(slot) {
    return Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT ? this.slots[slot] : null;
  }

  node(id) { return this.nodes.get(id) || null; }
  masters() { return Array.from(this.nodes.values()).filter((node) => node.role === 'master'); }
  replicas(masterId = undefined) {
    return Array.from(this.nodes.values()).filter((node) => node.role === 'replica' && (masterId === undefined || node.masterId === masterId));
  }

  withMoved(slot, node, options = {}) {
    const slots = this.slots.slice();
    const nodes = new Map(this.nodes);
    nodes.set(node.id, node);
    const current = slots[slot];
    slots[slot] = Object.freeze({ master: node.id, replicas: current?.replicas || Object.freeze([]), start: slot, end: slot });
    return new ClusterTopology({
      generation: Number(options.generation || this.generation + 1),
      source: 'MOVED',
      slots,
      nodes,
      complete: this.complete,
      coveredSlots: this.coveredSlots + (current ? 0 : 1),
      errors: this.errors,
    });
  }

  snapshot() {
    return {
      generation: this.generation,
      createdAt: this.createdAt,
      ageMs: Date.now() - this.createdAt,
      source: this.source,
      complete: this.complete,
      coveredSlots: this.coveredSlots,
      missingSlots: SLOT_COUNT - this.coveredSlots,
      nodes: Array.from(this.nodes.values(), (node) => ({
        id: node.id,
        role: node.role,
        masterId: node.masterId,
        endpoint: { ...node.endpoint },
        announced: { ...node.announced },
        health: node.health,
      })),
      errors: this.errors.slice(),
    };
  }
}

export { SLOT_COUNT };
export default ClusterTopology;
