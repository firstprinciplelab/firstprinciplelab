'use strict';

import { SdspaShellDefinition } from '#sdspa';

export default class TenantConsoleShell extends SdspaShellDefinition {
  static id = 'tenant-console';
  static view = 'layouts.tenant-console';
  static target = '#rn-tenant-layout';
  static pageTarget = '#app';
  static version = '3';
  static compatibilityKey = 'rawnode.tenant-console:v3';
  static buildId = process.env.APP_BUILD_ID || 'tenant-console-development';

  static defaults = {
    morph: true,
    preserveScroll: true,
    cache: { enabled: true, private: true, ttlMs: 15_000 },
    prefetch: { enabled: true, mode: 'intent' },
  };

  static layoutData(context) {
    return {
      tenantName: context.tenant?.name || 'Tenant',
      activePath: context.currentPath,
    };
  }
}
