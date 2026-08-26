// app/Services/Kanban/KanbanNotificationService.js
'use strict';

import KanbanNotification from '#models/KanbanNotification.js';
import { idOf } from './KanbanSupport.js';

export class KanbanNotificationService {
  constructor({ realtime = null, logger = console } = {}) {
    this.realtime = realtime;
    this.logger = logger || console;
  }

  async create({ userId, board = null, task = null, type, title, body = '', actionUrl = '', dedupeKey = null, payload = {}, expiresAt = null } = {}) {
    if (!userId || !type || !title) return null;
    try {
      if (dedupeKey) {
        const existing = await KanbanNotification.query().where('dedupe_key', String(dedupeKey)).first();
        if (existing) return existing;
      }
      const notification = await KanbanNotification.create({
        user_id: String(userId),
        board_id: board?.get?.('_id') ?? board?._id ?? null,
        task_id: task?.get?.('_id') ?? task?._id ?? null,
        type,
        title,
        body,
        action_url: actionUrl,
        dedupe_key: dedupeKey,
        payload,
        expires_at: expiresAt,
      });
      await this.realtime?.emit?.('notification.created', {
        notification: notification.toJSON?.() || {},
        board_id: board ? idOf(board) : null,
        task_id: task ? idOf(task) : null,
      }, { userIds: [String(userId)] });
      return notification;
    } catch (error) {
      this.logger?.warn?.('[KanbanNotificationService] Notification create failed.', { message: error?.message || String(error), type });
      return null;
    }
  }
}

export default KanbanNotificationService;
