'use strict';
import { EventEmitter } from 'node:events';
import { clusterIpc, publishToCluster, installClusterIpc } from '../core/Cluster.js';
import { createClusterEnvelope, validateClusterEnvelope } from './ClusterEnvelope.js';

export class IpcTransport extends EventEmitter {
  constructor(options = {}) { super(); installClusterIpc(); this.namespace = options.namespace || 'default'; this.maxBytes = Number(options.maxBytes) || 1024 * 1024; this.closed = false; this._handler = (message) => this._receive(message); clusterIpc.on('*', this._handler); }
  publish(type, payload, options = {}) { if (this.closed) return false; const envelope = createClusterEnvelope(type, payload, { ...options, namespace: this.namespace, maxBytes: this.maxBytes }); return publishToCluster({ cmd: 'TCP:ENTERPRISE_ENVELOPE', envelope, __namespace: this.namespace }, { namespace: this.namespace, maxBytes: this.maxBytes }); }
  _receive(message) { const envelope = message?.envelope; if (message?.cmd !== 'TCP:ENTERPRISE_ENVELOPE' || !validateClusterEnvelope(envelope, { namespace: this.namespace })) return; this.emit(envelope.type, envelope.payload, envelope); this.emit('message', envelope); }
  close() { if (this.closed) return; this.closed = true; clusterIpc.off('*', this._handler); this.removeAllListeners(); }
}
export default IpcTransport;
