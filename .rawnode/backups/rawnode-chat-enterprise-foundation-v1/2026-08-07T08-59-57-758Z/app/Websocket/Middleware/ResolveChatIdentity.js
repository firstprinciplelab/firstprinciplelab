'use strict';

import { normalizeClientId, normalizeDisplayName } from '../Support/ChatInput.js';
import { chatError } from '../Support/ChatError.js';
import { resolveWebSocketChatUser } from '../Support/ChatAuthenticatedUser.js';

export default class ResolveChatIdentity {
  static protocols = ['ws'];
  static dependencies = ['app', 'chat.sessionRevalidator'];

  constructor(app = null, revalidator = null) {
    this.app = app;
    this.revalidator = revalidator;
  }

  async handle(context, next) {
    const request = context.request;
    const socket = request.socket;
    let user = this.revalidator
      ? await this.revalidator.resolve(request)
      : await resolveWebSocketChatUser(this.app, request);

    if (!user) {
      const config = resolveConfig(this.app);
      if (config.identity?.allowGuests === false) {
        throw chatError('Authentication is required for chat.', 'CHAT_ROOM_FORBIDDEN', { status: 401, expose: true });
      }
      const clientId = normalizeClientId(request.query?.clientId || request.query?.client_id);
      const displayName = normalizeDisplayName(
        request.query?.displayName || request.query?.display_name,
        { min: config.identity?.minimumDisplayName, max: config.identity?.maximumDisplayName },
      );
      user = Object.freeze({
        id: `guest:${clientId}`,
        clientId,
        displayName,
        guest: true,
        role: 'guest',
        status: 'active',
        username: null,
        avatarUrl: null,
      });
    }

    if (!socket.data || typeof socket.data !== 'object') socket.data = Object.create(null);
    socket.data.user = user;
    socket.data.principal = user;
    socket.data.userId = user.id;
    socket.data.clientId = user.clientId || null;
    socket.data.chatIdentityValidatedAt = socket.data.chatIdentityValidatedAt || Date.now();
    request.user = user;
    if (!request.context || typeof request.context !== 'object') request.context = Object.create(null);
    request.context.user = user;
    return await next();
  }
}

function resolveConfig(app) {
  try {
    const config = app?.resolve?.('config');
    return config?.get?.('chat') || config?.chat || {};
  } catch { return {}; }
}
