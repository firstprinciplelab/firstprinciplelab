'use strict';

import { NotificationAuthorizationError, NotificationValidationError } from '../Errors/NotificationErrors.js';
import { deepFreeze, nowIso } from '../Support/canonical.js';

export class NotificationApplicationService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.queue = options.queue;
    this.worker = options.worker;
    this.csrf = options.csrf;
    this.config = options.config || {};
    this.clock = options.clock || Date;
  }

  async dashboard(actor) {
    this.authorize(actor, 'notifications.read');
    const queue = await this.queue.queue(actor);
    return deepFreeze({
      actor,
      queue,
      notifications: {
        unread: queue.unreadNotifications,
        recent: queue.recentNotifications,
      },
      worker: await this.worker.diagnostics(),
    });
  }

  async center(actor, options = {}) {
    this.authorize(actor, 'notifications.read');
    const [notifications, unread, preferences, worker] = await Promise.all([
      this.repository.listNotifications({
        accountId: actor.id,
        organizationId: actor.organizationId,
        limit: options.limit || this.config.workspace?.pageSize || 50,
        unreadOnly: options.unreadOnly === true,
      }),
      this.repository.countUnread(actor.id, actor.organizationId),
      this.repository.getPreferences(actor.id, actor.organizationId),
      this.worker.diagnostics(),
    ]);
    const renderedNotifications = notifications.map((notification) => ({
      ...notification,
      readToken: notification.status === 'UNREAD'
        ? this.csrf.issue(actor, 'notifications.mark-read', notification.id)
        : null,
    }));
    return deepFreeze({
      actor,
      owner: actor?.isOwner === true || actor?.hasRole?.('institution.owner') === true,
      notifications: renderedNotifications,
      unread,
      preferences: preferences || defaultPreferences(actor, this.config),
      worker,
      csrf: {
        markAll: this.csrf.issue(actor, 'notifications.mark-all-read', '*'),
        preferences: this.csrf.issue(actor, 'notifications.preferences', actor.id),
      },
    });
  }

  async markRead(actor, notificationId, token) {
    this.authorize(actor, 'notifications.mark-read');
    this.csrf.verify(token, actor, 'notifications.mark-read', notificationId);
    const result = await this.repository.markRead(notificationId, actor.id, nowIso(this.clock));
    if (!result) throw new NotificationValidationError('The notification was not found.');
    return result;
  }

  async markAllRead(actor, token) {
    this.authorize(actor, 'notifications.mark-read');
    this.csrf.verify(token, actor, 'notifications.mark-all-read', '*');
    return this.repository.markAllRead(actor.id, actor.organizationId, nowIso(this.clock));
  }

  async updatePreferences(actor, input, token) {
    this.authorize(actor, 'notifications.preferences.manage');
    this.csrf.verify(token, actor, 'notifications.preferences', actor.id);
    const updatedAt = nowIso(this.clock);
    return this.repository.savePreferences({
      id: `notification-preferences:${actor.organizationId}:${actor.id}`,
      accountId: actor.id,
      organizationId: actor.organizationId,
      channels: {
        inApp: true,
        mail: input.mail === true || input.mail === 'true' || input.mail === 'on' || input.mail === '1',
      },
      categories: {},
      createdAt: input.createdAt || updatedAt,
      updatedAt,
    });
  }

  authorize(actor, permission) {
    actor?.assertAuthenticated?.();
    if (actor?.isOwner || actor?.hasRole?.('institution.owner') || actor?.can?.(permission)) return true;
    throw new NotificationAuthorizationError();
  }
}

function defaultPreferences(actor, config) {
  return deepFreeze({
    id: `notification-preferences:${actor.organizationId}:${actor.id}`,
    accountId: actor.id,
    organizationId: actor.organizationId,
    channels: {
      inApp: true,
      mail: config.channels?.mail?.defaultEnabled === true,
    },
    categories: {},
  });
}

export default NotificationApplicationService;
