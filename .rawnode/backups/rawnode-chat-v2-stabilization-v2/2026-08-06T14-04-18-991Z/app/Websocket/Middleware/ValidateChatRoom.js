'use strict';
// app/Websocket/Middleware/ValidateChatRoom.js
import { normalizeRoomSlug } from '../Support/ChatInput.js';

export default class ValidateChatRoom {
  static protocols = ['ws'];

  constructor(app = null) {
    this.app = app;
  }

  async handle(context, next) {
    const request = context.request;
    const value = request.input('room', request.input('slug', null));
    if (value == null) return await next();

    const slug = normalizeRoomSlug(value);
    if (request.payload && typeof request.payload === 'object') request.payload.room = slug;
    const service = this.app?.resolve?.('chat.service');
    const room = await service.requireRoom(
      slug,
      request.user,
      context.route?.metadata?.roomAction || 'access',
    );
    request.context.chatRoom = room;

    if (context.route?.metadata?.mustBePresent === true) {
      const presence = this.app?.resolve?.('chat.presence');
      if (!presence?.isMember?.(slug, request.user.id, request.socket.id)) {
        const error = new Error('Join the room before performing this operation.');
        error.code = 'CHAT_ROOM_FORBIDDEN';
        error.status = 403;
        error.expose = true;
        throw error;
      }
    }

    return await next();
  }
}
