'use strict';
// app/Websocket/Middleware/ResolveChatIdentity.js
import {
  normalizeClientId,
  normalizeDisplayName,
} from '../Support/ChatInput.js';
import { chatError } from '../Support/ChatError.js';

export default class ResolveChatIdentity {
  static protocols = ['ws'];

  constructor(app = null) {
    this.app = app;
  }

  async handle(context, next) {
    const request = context.request;
    const socket = request.socket;
    const existing = request.user || socket?.data?.user || socket?.data?.principal || null;

    let user;
    if (existing?.id != null) {
      user = Object.freeze({
        id: String(existing.id),
        displayName: normalizeDisplayName(existing.displayName || existing.name || existing.email || 'Member'),
        guest: existing.guest === true,
        role: existing.role || 'member',
        avatarUrl: existing.avatarUrl || existing.avatar_url || null,
      });
    } else {
      const config = resolveConfig(this.app);
      if (config.identity?.allowGuests === false) {
        throw chatError('Authentication is required for chat.', 'CHAT_ROOM_FORBIDDEN', { status: 401 });
      }
      const clientId = normalizeClientId(request.query?.clientId || request.query?.client_id);
      const displayName = normalizeDisplayName(request.query?.displayName || request.query?.display_name, {
        min: config.identity?.minimumDisplayName,
        max: config.identity?.maximumDisplayName,
      });
      user = Object.freeze({
        id: `guest:${clientId}`,
        clientId,
        displayName,
        guest: true,
        role: 'guest',
        avatarUrl: null,
      });
    }

    if (!socket.data || typeof socket.data !== 'object') socket.data = Object.create(null);
    socket.data.user = user;
    socket.data.principal = user;
    socket.data.clientId = user.clientId || null;
    request.user = user;
    request.context.user = user;
    return await next();
  }
}

function resolveConfig(app) {
  try {
    const config = app?.resolve?.('config');
    return config?.get?.('chat') || config?.chat || {};
  } catch {
    return {};
  }
}
