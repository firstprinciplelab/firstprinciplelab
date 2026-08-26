'use strict';
import { resolveWebSocketChatUser } from '../../Websocket/Support/ChatAuthenticatedUser.js';
import { chatError } from '../../Websocket/Support/ChatError.js';
export default class ChatSessionRevalidator {
  constructor(options = {}) {
    this.app = options.app || null;
    this.enabled = options.enabled === true;
    this.required = options.required === true;
    this.intervalMs = Math.max(5_000, Number(options.intervalMs) || 60_000);
    this.metrics = options.metrics || null;
  }
  async resolve(request) {
    const socket = request?.socket;
    const existing = request?.user || socket?.data?.user || null;
    if (!this.enabled || existing?.guest === true) return existing || null;
    const last = Number(socket?.data?.chatIdentityValidatedAt || 0);
    if (existing && Date.now() - last < this.intervalMs) return existing;
    try {
      const user = await resolveWebSocketChatUser(this.app, request, { force: true });
      this.metrics?.increment?.('sessionRevalidations');
      if (!user) {
        if (!this.required) return existing || null;
        throw chatError('The authenticated Chat session is no longer valid.', 'CHAT_SESSION_REVOKED', { status: 401, expose: true });
      }
      if (existing?.id && String(existing.id) !== String(user.id)) throw chatError('The authenticated Chat identity changed during this connection.', 'CHAT_SESSION_IDENTITY_CHANGED', { status: 401, expose: true });
      if (socket?.data) socket.data.chatIdentityValidatedAt = Date.now();
      return user;
    } catch (error) {
      this.metrics?.increment?.('sessionRevalidationFailures');
      throw error;
    }
  }
  snapshot() { return Object.freeze({ enabled: this.enabled, required: this.required, intervalMs: this.intervalMs }); }
}
