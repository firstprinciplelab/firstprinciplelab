'use strict';
// app/Websocket/Support/ChatSchemas.js
import {
  assertSafePayload,
  boundedInteger,
  normalizeCursor,
  normalizeIdempotencyKey,
  normalizeMessageText,
  normalizePublicId,
  normalizeRoomDescription,
  normalizeRoomName,
  normalizeRoomSlug,
  plainObject,
} from './ChatInput.js';

function validate(callback) {
  return (payload) => {
    try {
      const input = plainObject(payload);
      assertSafePayload(input);
      callback(input);
      return true;
    } catch (error) {
      return {
        ok: false,
        message: error?.message || 'Chat payload validation failed.',
        errors: {
          code: error?.code || 'CHAT_INVALID_PAYLOAD',
          details: error?.details || null,
        },
      };
    }
  };
}

export const ChatSchemas = Object.freeze({
  empty: validate(() => {}),
  roomList: validate((input) => {
    if (input.search != null && String(input.search).length > 80) throw new Error('Room search is too long.');
    boundedInteger(input.limit, 50, 1, 100);
  }),
  roomCreate: validate((input) => {
    normalizeRoomName(input.name);
    normalizeRoomSlug(input.slug || input.name);
    normalizeRoomDescription(input.description);
  }),
  room: validate((input) => normalizeRoomSlug(input.room || input.slug)),
  history: validate((input) => {
    normalizeRoomSlug(input.room);
    normalizeCursor(input.cursor);
    boundedInteger(input.limit, 50, 1, 100);
  }),
  messageSend: validate((input) => {
    normalizeRoomSlug(input.room);
    normalizeMessageText(input.text);
    normalizeIdempotencyKey(input.idempotencyKey || input.idempotency_key);
    if (input.clientTempId != null) normalizePublicId(input.clientTempId, 'temporary identifier');
  }),
  messageMutation: validate((input) => {
    normalizePublicId(input.messageId || input.id, 'message identifier');
    if (input.text != null) normalizeMessageText(input.text);
  }),
  typing: validate((input) => normalizeRoomSlug(input.room)),
  read: validate((input) => {
    normalizeRoomSlug(input.room);
    if (input.messageId != null) normalizePublicId(input.messageId, 'message identifier');
  }),
});

export default ChatSchemas;
