'use strict';

// app/Websocket/Middleware/ValidateChatRoom.js

import {normalizeRoomSlug} from '../Support/ChatInput.js';

import {chatError} from '../Support/ChatError.js';

export default class ValidateChatRoom {
  static protocols = ['ws'];

  /*
   * RawNode's enterprise ServiceContainer uses explicit dependency metadata
   * when auto-wiring classes.
   */
  static dependencies = [
    'app',
    'chat.service',
    'chat.presence',
  ];

  constructor(
    app,
    chat,
    presence,
  ) {
    this.app = app;
    this.chat = chat;
    this.presence = presence;
  }

  async handle(
    context,
    next,
  ) {
    const request =
      context.request;

    const value =
      request.input(
        'room',
        request.input(
          'slug',
          null,
        ),
      );

    /*
     * Some routes do not operate on a room. In that case this middleware is a
     * no-op and the remaining middleware/controller pipeline continues.
     */
    if (value == null) {
      return await next();
    }

    const slug =
      normalizeRoomSlug(
        value,
      );

    if (
      request.payload &&
      typeof request.payload === 'object'
    ) {
      request.payload.room = slug;
    }

    if (!request.user?.id) {
      throw chatError(
        'A valid chat identity is required.',
        'CHAT_IDENTITY_INVALID',
        {
          status: 401,
          expose: true,
        },
      );
    }

    if (
      !this.chat ||
      typeof this.chat.requireRoom !==
        'function'
    ) {
      throw chatError(
        'The chat service is temporarily unavailable.',
        'CHAT_STORAGE_UNAVAILABLE',
        {
          status: 503,
          retryable: true,
          expose: false,
        },
      );
    }

    const room =
      await this.chat.requireRoom(
        slug,
        request.user,
        context.route?.metadata
          ?.roomAction ||
          'access',
      );

   
        if (
      !request.context ||
      typeof request.context !==
        'object'
    ) {
      request.context =
        Object.create(null);
    }

    request.context.chatRoom =
      room;

    if (
      context.route?.metadata
        ?.mustBePresent === true
    ) {
      if (
        !this.presence ||
        typeof this.presence.isMember !==
          'function'
      ) {
        throw chatError(
          'Chat presence is temporarily unavailable.',
          'CHAT_STORAGE_UNAVAILABLE',
          {
            status: 503,
            retryable: true,
            expose: false,
          },
        );
      }

      const socketId =
        request.socket?.id ||
        null;

      const present =
        socketId &&
        this.presence.isMember(
          slug,
          request.user.id,
          socketId,
        );

      if (!present) {
        throw chatError(
          'Join the room before performing this operation.',
          'CHAT_ROOM_FORBIDDEN',
          {
            status: 403,
            expose: true,
          },
        );
      }
    }

    return await next();
  }
}
