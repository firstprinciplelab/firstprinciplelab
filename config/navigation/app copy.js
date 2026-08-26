'use strict';

const APP_MENU = Object.freeze([
  {
    type: 'header',
    key: 'overview-header',
    label: 'Overview',
  },

  {
    key: 'dashboard',
    label: 'Dashboard',
    href: '/app/dashboard',
    icon: 'tabler-smart-home',
    description: 'Application overview and activity.',
  },

  {
    type: 'header',
    key: 'business-header',
    label: 'Business',
  },

  {
    key: 'operations',
    label: 'Operations',
    icon: 'tabler-building-store',
    description: 'Customers, orders, and reports.',
    children: [
      {
        key: 'customers',
        label: 'Customers',
        href: '/app/customers',
        icon: 'tabler-users',
      },
      {
        key: 'orders',
        label: 'Orders',
        href: '/app/orders',
        icon: 'tabler-shopping-cart',
        badge: '12',
        badgeTone: 'primary',
      },
      {
        key: 'reports',
        label: 'Reports',
        href: '/app/reports',
        icon: 'tabler-chart-bar',
      },
    ],
  },

  {
    type: 'header',
    key: 'account-header',
    label: 'Account',
  },

  {
    key: 'settings',
    label: 'Settings',
    icon: 'tabler-settings',
    description: 'Profile and security settings.',
    children: [
      {
        key: 'profile',
        label: 'Profile',
        href: '/app/settings/profile',
        icon: 'tabler-user',
      },
      {
        key: 'security',
        label: 'Security',
        href: '/app/settings/security',
        icon: 'tabler-shield-lock',
      },
    ],
  },

  {
    type: 'divider',
    key: 'resources-divider',
  },

  {
    key: 'documentation',
    label: 'Documentation',
    href: '/docs/1.x',
    icon: 'tabler-book-2',
    target: '_blank',
    rel: 'noopener noreferrer',
  },

  {
    key: 'public-site',
    label: 'Public Website',
    href: '/',
    icon: 'tabler-world',
    /*
     * The public website may use a different layout. Force an ordinary
     * document navigation rather than treating it as part of this app shell.
     */
    noSdspa: true,
  },
]);

function normalizePath(value) {
  try {
    const url = new URL(
      String(value || '/'),
      'http://rawnode.local',
    );

    const pathname = url.pathname.replace(/\/+$/, '');

    return pathname || '/';
  } catch {
    return '/';
  }
}

function isInternalHref(value) {
  const href = String(value || '').trim();

  return href.startsWith('/')
    && !href.startsWith('//');
}

function resolveItem(item, currentPath) {
  if (!item || item.hidden === true || item.visible === false) {
    return null;
  }

  const children = Array.isArray(item.children)
    ? item.children
      .map((child) => resolveItem(child, currentPath))
      .filter(Boolean)
    : [];

  const ownPath = isInternalHref(item.href)
    ? normalizePath(item.href)
    : null;

  const directActive =
    ownPath !== null
    && ownPath === currentPath;

  const descendantActive = children.some(
    (child) => child.active === true || child.open === true,
  );

  return Object.freeze({
    ...item,

    children: Object.freeze(children),

    active:
      item.active === true
      || directActive
      || descendantActive,

    open:
      item.open === true
      || descendantActive,
  });
}

/**
 * Produce a request-specific immutable menu tree.
 *
 * The server computes initial active/open state. After an SDSPA navigation,
 * rawnode-vuexy-shell.js refreshes the Vuexy active/open classes using the
 * committed browser URL.
 *
 * @param {string} currentPath
 * @returns {ReadonlyArray<object>}
 */
export function createAppMenu(currentPath = '/app/dashboard') {
  const normalized = normalizePath(currentPath);

  return Object.freeze(
    APP_MENU
      .map((item) => resolveItem(item, normalized))
      .filter(Boolean),
  );
}

export { APP_MENU };

export default createAppMenu;