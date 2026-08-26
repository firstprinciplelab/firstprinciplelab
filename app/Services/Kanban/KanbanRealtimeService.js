// app/Services/Kanban/KanbanRealtimeService.js
'use strict';

import { idOf } from './KanbanSupport.js';

export function boardRoom(boardId) { return `kanban.board.${String(boardId || '')}`; }
export function userRoom(userId) { return `kanban.user.${String(userId || '')}`; }

export class KanbanRealtimeService {
  constructor({ events = null, ws = null, logger = console } = {}) {
    this.events = events;
    this.ws = ws;
    this.logger = logger || console;
  }

  namespace() {
    try { return this.ws?.of?.('/kanban') || this.ws; } catch { return this.ws; }
  }

  async emit(name, payload = {}, { boardId = null, userIds = [] } = {}) {
    const resolvedBoardId = boardId || payload.board_id || payload.boardId || idOf(payload.board || '');
    const packet = {
      ...payload,
      event: name,
      board_id: resolvedBoardId || null,
      occurred_at: new Date().toISOString(),
    };

    try { await this.events?.dispatch?.(`kanban:${name}`, packet); } catch {}
    try { this.events?.emit?.(`kanban:${name}`, packet); } catch {}

    const namespace = this.namespace();
    try {
      if (resolvedBoardId && typeof namespace?.to === 'function') {
        namespace.to(boardRoom(resolvedBoardId)).emit?.(`kanban:${name}`, packet);
        namespace.to(boardRoom(resolvedBoardId)).emit?.('kanban:changed', packet);
      }
      for (const uid of [...new Set((userIds || []).map(String).filter(Boolean))]) {
        namespace?.to?.(userRoom(uid))?.emit?.(`kanban:${name}`, packet);
        namespace?.to?.(userRoom(uid))?.emit?.('kanban:changed', packet);
      }
      if (!resolvedBoardId && !userIds?.length) namespace?.emit?.(`kanban:${name}`, packet);
    } catch (error) {
      this.logger?.warn?.('[KanbanRealtimeService] WebSocket broadcast failed.', { message: error?.message || String(error), event: name });
    }

    return packet;
  }
}

export default KanbanRealtimeService;
