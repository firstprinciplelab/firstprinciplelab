'use strict';

// app/Http/Live/MailUnreadCounter.js

import { LiveComponent } from '#live';
import MailMailboxItem from '#models/MailMailboxItem.js';

function clean(value) {
  return String(value ?? '').trim();
}

export default class MailUnreadCounter extends LiveComponent {
  static key = 'MailUnreadCounter';
  static view = 'live.mail-unread-counter';
  static actions = ['refresh'];

  // Re-run the component action when mailbox WebSocket/Live broadcasts arrive.
  static listeners = {
    'mail:message:received': 'refresh',
    'mail:message:read': 'refresh',
    'mail:mailbox:changed': 'refresh',
  };

  static shouldPersist = false;
  static shouldBroadcast = false;

  async mount(props = {}) {
    await super.mount({
      userId: clean(props.userId || props.user_id),
      count: 0,
      label: props.label || 'Unread mail',
      href: props.href || '/app-email',
      compact: props.compact !== false,
    });
    await this.refresh();
  }

  async refresh() {
    const userId = clean(this.state.userId);
    this.state.count = userId ? await MailMailboxItem.unreadFor(userId).count() : 0;
    this.state.updatedAt = new Date().toISOString();
  }
}
