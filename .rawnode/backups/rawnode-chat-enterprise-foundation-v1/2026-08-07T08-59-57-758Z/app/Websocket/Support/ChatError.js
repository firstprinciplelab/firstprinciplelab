'use strict';

// app/Websocket/Support/ChatError.js
const SAFE_CODES = new Set([
  'CHAT_INVALID_PAYLOAD',
  'CHAT_IDENTITY_INVALID',
  'CHAT_ROOM_INVALID',
  'CHAT_ROOM_NOT_FOUND',
  'CHAT_ROOM_DISABLED',
  'CHAT_ROOM_FORBIDDEN',
  'CHAT_ROOM_EXISTS',
  'CHAT_MESSAGE_REQUIRED',
  'CHAT_MESSAGE_TOO_LONG',
  'CHAT_MESSAGE_NOT_FOUND',
  'CHAT_MESSAGE_FORBIDDEN',
  'CHAT_MESSAGE_DELETED',
  'CHAT_RATE_LIMITED',
  'CHAT_STORAGE_UNAVAILABLE',
  'CHAT_IDEMPOTENCY_CONFLICT',
]);

export class ChatError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'Chat operation failed.'), options.cause ? { cause: options.cause } : undefined);
    this.name = 'ChatError';
    this.code = options.code || 'CHAT_ERROR';
    this.status = Number(options.status) || 400;
    this.expose = options.expose !== false;
    this.details = options.details || null;
    this.retryable = options.retryable === true;
  }

  safe(production = true) {
    const code = SAFE_CODES.has(this.code) ? this.code : 'CHAT_ERROR';
    return {
      code,
      message: production && this.expose !== true
        ? 'The chat operation could not be completed.'
        : this.message,
      status: this.status,
      retryable: this.retryable,
      details: this.expose === true ? this.details : null,
    };
  }
}

export function chatError(message, code, options = {}) {
  return new ChatError(message, {
    ...options,
    code,
  });
}

export function isChatError(error) {
  return error instanceof ChatError || String(error?.code || '').startsWith('CHAT_');
}

export default ChatError;
