'use strict';

import { isDuplicateKeyError } from '#rawmongo';
import ChatOutbox from '#models/ChatOutbox.js';
import ChatRoomSequence from '#models/ChatRoomSequence.js';
import { CHAT_DELIVERY_STATE } from './ChatDeliveryState.js';
import { safeError, safeLog } from '../Support/safe.js';

export default class ChatDeliveryService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.serializer = options.serializer;
    this.metrics = options.metrics || null;
    this.logger = options.logger || console;
    this.enabled = options.enabled === true;
    this.required = options.required === true;
    this.outboxRetentionMs = Math.max(60_000, Number(options.outboxRetentionMs) || 7 * 86_400_000);
    this.stats = { persisted: 0, duplicates: 0, outboxCreated: 0, outboxFailures: 0, delivered: 0 };
    this.lastError = null;
  }

  async persistMessage(attributes) {
    if (!this.enabled) return await this.repository.createMessage(attributes);
    const sequence = await this.nextSequence(attributes.roomSlug);
    const result = await this.repository.createMessage({ ...attributes, sequence });
    const serialized = this.serializer.message(result.message);
    const outbox = await this.ensureOutbox({
      messageId: serialized.id,
      room: serialized.room,
      sequence: serialized.sequence || sequence,
      payload: { message: serialized },
    });
    if (result.duplicate) this.stats.duplicates++; else this.stats.persisted++;
    return {
      ...result,
      sequence: serialized.sequence || sequence,
      outboxId: outbox?.get?.('id') || outbox?.id || null,
      deliveryState: outbox?.get?.('status') || outbox?.status || CHAT_DELIVERY_STATE.PENDING,
    };
  }

  async nextSequence(roomSlug) {
    const now = new Date();
    const document = await ChatRoomSequence.findOneAndUpdate(
      { room_slug: String(roomSlug) },
      {
        $inc: { sequence: 1 },
        $set: { updated_at: now },
        $setOnInsert: { room_slug: String(roomSlug), created_at: now, version: 0 },
      },
      { upsert: true, returnDocument: 'after' },
    );
    const value = Number(document?.get?.('sequence') ?? document?.sequence);
    if (!Number.isSafeInteger(value) || value < 1) {
      const error = new Error('Chat room sequence allocation failed.');
      error.code = 'CHAT_SEQUENCE_ALLOCATION_FAILED';
      throw error;
    }
    return value;
  }

  async ensureOutbox(input) {
    const id = `message:${input.messageId}:message:new`;
    const now = new Date();
    try {
      const model = await ChatOutbox.create({
        id,
        event: 'message:new',
        namespace: '/chat',
        room_slug: input.room,
        aggregate_type: 'chat_message',
        aggregate_id: input.messageId,
        sequence: input.sequence,
        payload: input.payload,
        status: CHAT_DELIVERY_STATE.PENDING,
        attempts: 0,
        available_at: now,
        locked_by: null,
        lock_expires_at: null,
        delivered_at: null,
        last_error: null,
        expires_at: new Date(now.getTime() + this.outboxRetentionMs),
      });
      this.stats.outboxCreated++;
      return model;
    } catch (error) {
      if (isDuplicateKeyError(error)) return await ChatOutbox.query().where('id', id).first();
      this.stats.outboxFailures++;
      this.lastError = safeError(error);
      safeLog(this.logger, 'error', '[ChatDeliveryService] Outbox persistence failed.', { id, error: this.lastError });
      if (this.required) throw error;
      return null;
    }
  }

  async markDelivered(outboxId, details = {}) {
    if (!this.enabled || !outboxId) return false;
    const now = new Date();
    try {
      const result = await ChatOutbox.updateOne(
        { id: outboxId },
        { $set: {
          status: CHAT_DELIVERY_STATE.DELIVERED,
          delivered_at: now,
          updated_at: now,
          locked_by: null,
          lock_expires_at: null,
          last_error: null,
          delivery_details: details,
        } },
      );
      if (Number(result?.matchedCount || 0) > 0) this.stats.delivered++;
      return Number(result?.matchedCount || 0) > 0;
    } catch (error) {
      this.lastError = safeError(error);
      if (this.required) throw error;
      return false;
    }
  }

  snapshot() {
    return Object.freeze({
      enabled: this.enabled, required: this.required, stats: { ...this.stats },
      lastError: this.lastError, at: Date.now(),
    });
  }
}
