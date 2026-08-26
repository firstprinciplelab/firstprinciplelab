'use strict';

export default class MessageController {
  constructor(app) {
    this.app = app;
  }

  created(request) {
    const message = request.payload?.message;
    if (!message) return;
    const observed = this.app.gapDetector?.observe?.(message) || null;
    if (observed?.duplicate === true) return;
    this.app.store.upsertMessage({ ...message, delivery: 'delivered' }, { incoming: true });
    this.app.store.incrementDiagnostic('messagesReceived');
    if (message.room === this.app.store.activeRoom()) {
      void this.app.service.markRead(message.id).catch(() => {});
    }
  }

  updated(request) {
    const message = request.payload?.message;
    if (message) this.app.store.upsertMessage(message);
  }

  deleted(request) {
    const message = request.payload?.message;
    if (message) this.app.store.deleteMessage(message);
  }

  typing(request) {
    const payload = request.payload || {};
    this.app.store.updateTyping(payload.room, payload.user, payload.typing === true);
  }
}
