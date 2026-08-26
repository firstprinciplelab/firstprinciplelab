'use strict';

export class ConnectionRegistry {
  constructor(options = {}) { this.maxSnapshot = Math.max(1, Number(options.maxSnapshot) || 10_000); this.sockets = new Set(); this.contexts = new WeakMap(); this.byId = new Map(); this.byIp = new Map(); }
  add(socket, context) {
    this.sockets.add(socket); this.contexts.set(socket, context); this.byId.set(context.id, socket);
    const set = this.byIp.get(context.ip) || new Set(); set.add(socket); this.byIp.set(context.ip, set); return context;
  }
  remove(socket) {
    const context = this.contexts.get(socket); this.sockets.delete(socket);
    if (context) { this.byId.delete(context.id); const set = this.byIp.get(context.ip); if (set) { set.delete(socket); if (!set.size) this.byIp.delete(context.ip); } }
    return context || null;
  }
  updateIp(socket, nextIp) {
    const context = this.contexts.get(socket);
    if (!context) return false;
    const normalized = String(nextIp || 'unknown');
    if (context.ip === normalized) return true;
    const previous = this.byIp.get(context.ip);
    if (previous) { previous.delete(socket); if (!previous.size) this.byIp.delete(context.ip); }
    context.ip = normalized;
    const current = this.byIp.get(normalized) || new Set();
    current.add(socket);
    this.byIp.set(normalized, current);
    return true;
  }
  get(socket) { return this.contexts.get(socket) || null; }
  getById(id) { const socket = this.byId.get(String(id)); return socket ? { socket, context: this.get(socket) } : null; }
  countByIp(ip) { return this.byIp.get(String(ip))?.size || 0; }
  get size() { return this.sockets.size; }
  snapshot(options = {}) {
    const limit = Math.min(this.maxSnapshot, Math.max(1, Number(options.limit) || 1000)); const out = [];
    for (const socket of this.sockets) { const ctx = this.get(socket); if (!ctx) continue; out.push({ id: ctx.id, ip: ctx.ip, secure: ctx.secure, alpnProtocol: ctx.alpnProtocol, connectedAt: ctx.connectedAt, lastActiveAt: ctx.lastActiveAt, bytesIn: ctx.bytesIn, bytesOut: ctx.bytesOut, principalId: ctx.principal?.id ?? ctx.principal?.sub ?? null, tenantId: ctx.tenantId ?? null, remoteAddress: ctx.remoteAddress, remotePort: ctx.remotePort }); if (out.length >= limit) break; }
    return out;
  }
  clear() { this.sockets.clear(); this.byId.clear(); this.byIp.clear(); this.contexts = new WeakMap(); }
}
export default ConnectionRegistry;
