'use strict';

import { deepFreeze, uniqueStrings } from '../Support/canonical.js';

export class NotificationRecipientResolver {
  constructor(options = {}) {
    this.identityRepository = options.identityRepository;
    if (!this.identityRepository?.listRecipientIdentities) {
      throw new TypeError('NotificationRecipientResolver requires identityRepository.listRecipientIdentities().');
    }
  }

  async resolve(selectors = [], context = {}) {
    const organizationId = context.organizationId || null;
    const output = new Map();
    for (const selector of selectors || []) {
      const records = await this.identityRepository.listRecipientIdentities({
        organizationId: selector.organizationId || organizationId,
        accountIds: selector.accountId ? [selector.accountId] : selector.accountIds,
        roles: selector.role ? [selector.role] : selector.roles,
        permissions: selector.permission ? [selector.permission] : selector.permissions,
      });
      for (const recipient of records || []) output.set(recipient.accountId, recipient);
    }
    return deepFreeze([...output.values()].map((entry) => ({
      accountId: String(entry.accountId),
      personId: entry.personId == null ? null : String(entry.personId),
      displayName: String(entry.displayName || entry.email || entry.accountId),
      email: entry.email == null ? null : String(entry.email),
      organizationId: String(entry.organizationId || organizationId || ''),
      roles: Object.freeze(uniqueStrings(entry.roles)),
      permissions: Object.freeze(uniqueStrings(entry.permissions)),
    })));
  }
}

export default NotificationRecipientResolver;
