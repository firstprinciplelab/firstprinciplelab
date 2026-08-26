'use strict';

import { SdspaApplicationDefinition } from '#sdspa';

export default class SupportPortalApplication extends SdspaApplicationDefinition {
  static id = 'support';
  static basePath = '/support';
  static shell = 'support';
  static routeNamePrefix = 'support';
  static viewRoot = 'sdspa.pages';
  static middleware = ['web', 'auth'];

  static defaults = {
    morph: true,
    preserveScroll: true,
    titleStrategy: 'server',
    cache: { enabled: true, ttlMs: 30_000, private: true },
    prefetch: { enabled: true, mode: 'intent' },
  };

  static async data(context) {
    context.throwIfAborted();
    const config = context.config;
    return {
      appName: config?.get?.('app.name') || 'RawNode Support',
      currentUser: context.user,
    };
  }

  static async layoutData(context) {
    return {
      currentYear: new Date().getUTCFullYear(),
      appCurrentPath: context.currentPath,
      currentRouteName: context.routeName,
    };
  }

  static async menu(context) {
    const canManage = Boolean(context.user?.is_admin || context.user?.role === 'admin');
    return [
      { label: 'Overview', href: context.urlFor('support.overview') },
      { label: 'Tickets', href: context.urlFor('support.tickets') },
      ...(canManage
        ? [{ label: 'Settings', href: context.urlFor('support.settings') }]
        : []),
    ];
  }
}
