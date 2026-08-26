'use strict';

import { TcpCapacityError, TcpProtocolError } from '../errors/TcpError.js';

class ChunkQueue {
  constructor() {
    this.chunks = [];
    this.offset = 0;
    this.bytes = 0;
  }

  push(chunk) {
    const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (!value.length) return;
    this.chunks.push(value);
    this.bytes += value.length;
  }

  read(length) {
    if (length < 0 || this.bytes < length) return null;
    if (length === 0) return Buffer.alloc(0);

    const first = this.chunks[0];
    const available = first.length - this.offset;
    if (available >= length) {
      const output = first.subarray(this.offset, this.offset + length);
      this.offset += length;
      this.bytes -= length;
      if (this.offset === first.length) {
        this.chunks.shift();
        this.offset = 0;
      }
      return output;
    }

    const output = Buffer.allocUnsafe(length);
    let written = 0;
    while (written < length) {
      const current = this.chunks[0];
      const take = Math.min(length - written, current.length - this.offset);
      current.copy(output, written, this.offset, this.offset + take);
      written += take;
      this.offset += take;
      this.bytes -= take;
      if (this.offset === current.length) {
        this.chunks.shift();
        this.offset = 0;
      }
    }
    return output;
  }

  clear() {
    this.chunks.length = 0;
    this.offset = 0;
    this.bytes = 0;
  }
}

/**
 * Legacy four-byte length-prefixed parser retained for compatibility.
 *
 * The original constructor signature remains valid:
 *   new MessageParser(onMessage)
 *
 * Enterprise limits can be supplied additively as the second argument.
 */
export class MessageParser {
  constructor(onMessage, options = {}) {
    if (typeof onMessage !== 'function') throw new TypeError('MessageParser requires an onMessage callback');
    this.onMessage = onMessage;
    this.maxMessageSize = Math.max(1, Number(options.maxMessageSize) || 8 * 1024 * 1024);
    this.maxBufferedBytes = Math.max(this.maxMessageSize + 4, Number(options.maxBufferedBytes) || 16 * 1024 * 1024);
    this.maxMessagesPerParse = Math.max(1, Number(options.maxMessagesPerParse) || 100_000);
    this.queue = new ChunkQueue();
    this.needed = 0;
    this.state = 'HEADER';
    this.messages = 0;
    this.closed = false;
  }

  /**
   * Feeds raw TCP chunks into the parser while bounding retained memory.
   * Handles sticky and fragmented packets without concatenating the entire
   * accumulated receive buffer for every network chunk.
   */
  parse(chunk) {
    if (this.closed) throw new TcpProtocolError('MessageParser is closed', { code: 'TCP_LEGACY_PARSER_CLOSED' });
    const input = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk || []);
    if (this.queue.bytes + input.length > this.maxBufferedBytes) {
      throw new TcpCapacityError('Legacy parser buffered-byte limit exceeded', {
        code: 'TCP_LEGACY_BUFFER_LIMIT',
        meta: { bufferedBytes: this.queue.bytes, incomingBytes: input.length, maxBufferedBytes: this.maxBufferedBytes },
      });
    }
    this.queue.push(input);

    let emitted = 0;
    while (emitted < this.maxMessagesPerParse) {
      if (this.state === 'HEADER') {
        const header = this.queue.read(4);
        if (!header) break;
        this.needed = header.readUInt32BE(0);
        if (this.needed > this.maxMessageSize) {
          this.reset();
          throw new TcpCapacityError('Legacy message size limit exceeded', {
            code: 'TCP_LEGACY_MESSAGE_TOO_LARGE',
            meta: { messageBytes: this.needed, maxMessageSize: this.maxMessageSize },
          });
        }
        this.state = 'BODY';
      }

      if (this.state === 'BODY') {
        const payload = this.queue.read(this.needed);
        if (!payload) break;
        this.state = 'HEADER';
        this.needed = 0;
        this.messages++;
        emitted++;
        this.onMessage(payload);
      }
    }

    if (emitted >= this.maxMessagesPerParse && this.queue.bytes > 0) {
      throw new TcpCapacityError('Legacy parser frame budget exceeded', {
        code: 'TCP_LEGACY_FRAME_BUDGET_EXCEEDED',
        meta: { maxMessagesPerParse: this.maxMessagesPerParse, bufferedBytes: this.queue.bytes },
      });
    }
    return emitted;
  }

  reset() {
    this.queue.clear();
    this.needed = 0;
    this.state = 'HEADER';
    return this;
  }

  close() {
    this.closed = true;
    this.reset();
  }

  snapshot() {
    return {
      state: this.state,
      needed: this.needed,
      bufferedBytes: this.queue.bytes,
      messages: this.messages,
      maxMessageSize: this.maxMessageSize,
      maxBufferedBytes: this.maxBufferedBytes,
      closed: this.closed,
    };
  }

  /** Packs data using the historical [Length(4)][JSON payload] envelope. */
  static pack(data, options = {}) {
    const payload = Buffer.isBuffer(data) && options.raw === true ? data : Buffer.from(JSON.stringify(data));
    const maxMessageSize = Math.max(1, Number(options.maxMessageSize) || 8 * 1024 * 1024);
    if (payload.length > maxMessageSize) {
      throw new TcpCapacityError('Legacy message size limit exceeded', {
        code: 'TCP_LEGACY_MESSAGE_TOO_LARGE',
        meta: { messageBytes: payload.length, maxMessageSize },
      });
    }
    const output = Buffer.allocUnsafe(4 + payload.length);
    output.writeUInt32BE(payload.length, 0);
    payload.copy(output, 4);
    return output;
  }

  /** Allocation-minimal alternative for callers able to use vectored writes. */
  static packParts(data, options = {}) {
    const payload = Buffer.isBuffer(data) && options.raw === true ? data : Buffer.from(JSON.stringify(data));
    const maxMessageSize = Math.max(1, Number(options.maxMessageSize) || 8 * 1024 * 1024);
    if (payload.length > maxMessageSize) {
      throw new TcpCapacityError('Legacy message size limit exceeded', {
        code: 'TCP_LEGACY_MESSAGE_TOO_LARGE',
        meta: { messageBytes: payload.length, maxMessageSize },
      });
    }
    const header = Buffer.allocUnsafe(4);
    header.writeUInt32BE(payload.length, 0);
    return [header, payload];
  }
}

export default MessageParser;
