
'use strict';

import { EventBus } from '../internal/EventBus.js';
import { LiveConnection } from './LiveConnection.js';
import { LivePatchCoordinator } from './LivePatchCoordinator.js';
import { LiveStateRecovery } from './LiveStateRecovery.js';

export class LiveRuntime extends EventBus {
  constructor(options = {}) {
    super({ maxListeners: options.maxListeners || 500, errorHandler: options.onError }); this.runtime = options.runtime || null; this.connection = options.connection || new LiveConnection(options); this.patches = options.patches || new LivePatchCoordinator({ security: this.runtime?.security || options.security, ...options }); this.recovery = options.recovery || new LiveStateRecovery(options); this.components = new Map(); this.rooms = new Set(); this.started = false;
    this.connection.on('patch', (payload, packet) => void this._patch(payload, packet)); this.connection.on('packet', (packet) => this.emit('packet', packet)); this.connection.on('open', () => void this._recover()); this.runtime && (this.runtime.live = this); this.runtime?.provide?.('live', this);
  }
  async start() { if (this.started) return this; this.started = true; await this.recovery.restore(); await this.connection.connect(); return this; }
  register(id, component, options = {}) { const key = String(id); const generation = (this.components.get(key)?.generation || 0) + 1; this.components.set(key, { component, generation, options }); return () => this.components.delete(key); }
  async action(id, action, params = [], options = {}) { const record = this.components.get(String(id)); return this.connection.action(String(id), action, params, { ...options, generation: record?.generation, state: options.state ?? record?.component?.state }); }
  async join(room, metadata = {}) { await this.connection.join(room, metadata); this.rooms.add(room); await this.recovery.save({ rooms: [...this.rooms] }); }
  async leave(room) { await this.connection.leave(room); this.rooms.delete(room); await this.recovery.save({ rooms: [...this.rooms] }); }
  async _patch(payload, packet) { try { const result = await this.patches.apply({ ...packet, payload }); this.emit('patched', result, packet); } catch (error) { this.emit('liveError', error, packet); } }
  async _recover() { for (const room of this.recovery.state.rooms || []) { try { await this.connection.join(room); this.rooms.add(room); } catch {} } this.connection.send('recovery_sync', { token: this.recovery.state.token, components: [...this.components.keys()] }); }
  snapshot() { return { started: this.started, components: this.components.size, rooms: [...this.rooms], connection: this.connection.snapshot() }; }
  async close() { await this.recovery.save({ rooms: [...this.rooms], components: Object.fromEntries([...this.components].map(([id, value]) => [id, { generation: value.generation }])) }); await this.connection.close(); this.components.clear(); this.rooms.clear(); this.started = false; super.close(); }
}
export function createLiveRuntime(options) { return new LiveRuntime(options); }
