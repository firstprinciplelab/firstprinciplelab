'use strict';

import { safeClone } from '../support/safe.js';

export class WsRequest {
  constructor(options = {}) {
    const socket = options.socket;
    const handshake = socket?.handshake || options.handshake || Object.create(null);
    this.id = options.id || `${socket?.id || 'ws'}:${Date.now()}:${options.sequence || 0}`;
    this.event = String(options.event || options.route?.eventValue || options.route?.kind || 'connection');
    this.payload = options.payload;
    this.body = options.payload;
    this.socket = socket;
    this.namespace = options.namespace || socket?.nsp?.name || socket?.namespace || options.route?.namespaceValue || '/';
    this.handshake = handshake;
    this.headers = handshake.headers || options.headers || Object.create(null);
    this.query = handshake.query || options.query || Object.create(null);
    this.address = handshake.address || socket?.conn?.remoteAddress || socket?.conn?.socket?.remoteAddress || null;
    this.rooms = Array.isArray(socket?.joinedRooms) ? socket.joinedRooms : Array.from(socket?.rooms || []);
    this.user = options.user ?? socket?.data?.user ?? socket?.data?.principal ?? null;
    this.tenant = options.tenant ?? socket?.data?.tenant ?? socket?.data?.tenantId ?? null;
    this.tenantId = this.tenant?.id || this.tenant || null;
    this.route = options.route || null;
    this.params = options.params || Object.create(null);
    this.signal = options.signal || null;
    this.app = options.app || null;
    this.container = options.container || this.app?.container || null;
    this.context = options.context || Object.create(null);
    this.receivedAt = options.receivedAt || Date.now();
  }

  header(name, fallback = undefined) {
    const wanted = String(name).toLowerCase();
    for (const [key, value] of Object.entries(this.headers || {})) if (key.toLowerCase() === wanted) return value;
    return fallback;
  }
  input(key, fallback = undefined) { return this.payload && typeof this.payload === 'object' && key in this.payload ? this.payload[key] : fallback; }
  safe() { return safeClone({ id: this.id, event: this.event, namespace: this.namespace, params: this.params, user: this.user, tenant: this.tenant, receivedAt: this.receivedAt }); }
}

export default WsRequest;


