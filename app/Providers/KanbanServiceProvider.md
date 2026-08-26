// app/Providers/KanbanServiceProvider.js
'use strict';

import { User } from '#models/User.js';
import KanbanBoard from '#models/KanbanBoard.js';
import KanbanService from '#services/Kanban/KanbanService.js';
import KanbanRealtimeTicketService from '#services/Kanban/KanbanRealtimeTicketService.js';
import { boardRoom, userRoom } from '#services/Kanban/KanbanRealtimeService.js';
import { findById, userId, safeResolve } from '#services/Kanban/KanbanSupport.js';

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  return app?.container?.singleton?.(key, factory);
}

export default class KanbanServiceProvider {
  static dependencies = ['app'];
  static priority = 36;

  constructor(app) {
    this.app = app;
    this._namespaceBound = false;
  }

  register() {
    bindSingleton(this.app, 'kanban.realtime.tickets', () => new KanbanRealtimeTicketService());

    bindSingleton(this.app, 'kanban.service', () => new KanbanService({
      access: safeResolve(this.app, 'access'),
      events: safeResolve(this.app, 'events'),
      ws: safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket'),
      storage: safeResolve(this.app, 'storage'),
      cache: safeResolve(this.app, 'cache'),
      logger: safeResolve(this.app, 'logger', console),
    }));

    bindSingleton(this.app, 'kanban.access', () => this.app.resolve('kanban.service').access);
    bindSingleton(this.app, 'kanban.activity', () => this.app.resolve('kanban.service').activity);
    bindSingleton(this.app, 'kanban.realtime', () => this.app.resolve('kanban.service').realtime);
    bindSingleton(this.app, 'kanban.notifications', () => this.app.resolve('kanban.service').notifications);
    bindSingleton(this.app, 'kanban.uploads', () => this.app.resolve('kanban.service').uploads);

    if (typeof this.app.kanban !== 'function') this.app.kanban = () => this.app.resolve('kanban.service');
  }

  async boot() {
    this.bindNamespace();
  }

  bindNamespace() {
    if (this._namespaceBound || process.env.KANBAN_REALTIME === 'false') return;
    const ws = safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket');
    if (!ws?.of) return;

    const namespace = ws.of('/kanban');
    if (!namespace?.use || !namespace?.on) return;

    const tickets = this.app.resolve('kanban.realtime.tickets');

    namespace.use(async (socket, next) => {
      try {
        const ticket = socket?.handshake?.query?.ticket || socket?.handshake?.query?.token || '';
        const claims = tickets.verify(ticket);
        const user = await findById(User, claims.sub);
        if (!user || String(user.get?.('status') || user.status || 'active') !== 'active') {
          throw new Error('Kanban realtime user is unavailable.');
        }
        socket.data = socket.data || Object.create(null);
        socket.data.user = user;
        socket.user = user;
        socket.data.claims = claims;
        next?.();
      } catch (error) {
        next?.(error);
      }
    });

    namespace.on('connection', (socket) => {
      const user = socket?.data?.user || socket?.user || null;
      const uid = userId(user);
      if (!uid) return socket.disconnect?.(1008, 'Unauthenticated');

      socket.join?.(userRoom(uid));

      socket.on?.('kanban:subscribe', async (payload = {}, ack = null) => {
        try {
          const service = this.app.resolve('kanban.service');
          const boardIds = Array.isArray(payload.board_ids)
            ? payload.board_ids
            : Array.isArray(payload.boardIds)
              ? payload.boardIds
              : payload.board_id ? [payload.board_id] : [];
          const subscribed = [];
          for (const boardId of [...new Set(boardIds.map(String).filter(Boolean))].slice(0, 100)) {
            const board = await findById(KanbanBoard, boardId);
            if (!board || !(await service.access.canViewBoard(user, board))) continue;
            socket.join?.(boardRoom(boardId));
            subscribed.push(boardId);
          }
          if (typeof ack === 'function') ack({ ok: true, subscribed });
        } catch (error) {
          if (typeof ack === 'function') ack({ ok: false, message: error?.message || 'Kanban subscription failed.' });
        }
      });

      socket.on?.('kanban:unsubscribe', (payload = {}, ack = null) => {
        const boardIds = Array.isArray(payload.board_ids)
          ? payload.board_ids
          : Array.isArray(payload.boardIds)
            ? payload.boardIds
            : payload.board_id ? [payload.board_id] : [];
        const unsubscribed = [...new Set(boardIds.map(String).filter(Boolean))].slice(0, 100);
        for (const boardId of unsubscribed) socket.leave?.(boardRoom(boardId));
        if (typeof ack === 'function') ack({ ok: true, unsubscribed });
      });
    });

    this._namespaceBound = true;
  }
}

export { KanbanServiceProvider };