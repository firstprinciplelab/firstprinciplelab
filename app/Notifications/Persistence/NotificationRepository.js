'use strict';

export class NotificationRepository {
  async transaction(_operation) { throw new Error('NotificationRepository.transaction() is not implemented.'); }
  async createNotification(_record, _options) { throw new Error('NotificationRepository.createNotification() is not implemented.'); }
  async listNotifications(_query) { throw new Error('NotificationRepository.listNotifications() is not implemented.'); }
  async countUnread(_accountId, _organizationId) { throw new Error('NotificationRepository.countUnread() is not implemented.'); }
  async markRead(_id, _accountId, _readAt) { throw new Error('NotificationRepository.markRead() is not implemented.'); }
  async markAllRead(_accountId, _organizationId, _readAt) { throw new Error('NotificationRepository.markAllRead() is not implemented.'); }
  async appendDelivery(_record, _options) { throw new Error('NotificationRepository.appendDelivery() is not implemented.'); }
  async getPreferences(_accountId, _organizationId) { return null; }
  async savePreferences(_record, _options) { throw new Error('NotificationRepository.savePreferences() is not implemented.'); }
  async diagnostics() { return {}; }
}

export default NotificationRepository;
