'use strict';

/**
 * RawNode / Vuexy sidebar active-state resolver.
 *
 * Responsibilities:
 * - Match current URL against sidebar links.
 * - Add `active` to the current menu item.
 * - Add `open active` to parent menu groups.
 * - Support normal page loads, history.pushState(), back/forward, and SPA events.
 *
 * Zero dependencies.
 */

const ROOT_SELECTOR = '[data-menu-root], .menu-inner';
const MENU_ITEM_SELECTOR = '.menu-item';
const MENU_LINK_SELECTOR = 'a.menu-link[href]';

const ACTIVE_CLASS = 'active';
const OPEN_CLASS = 'open';

function normalizePath(value) {
    try {
        const url = new URL(String(value || '/'), window.location.origin);

        let path = decodeURIComponent(url.pathname || '/');

        path = path.replace(/\/{2,}/g, '/');
        path = path.replace(/\/+$/, '');

        return path || '/';
    } catch {
        return '/';
    }
}

function isSkippableHref(href) {
    if (!href) return true;

    const value = String(href).trim().toLowerCase();

    return (
        value === '#' ||
        value === 'javascript:void(0);' ||
        value === 'javascript:void(0)' ||
        value.startsWith('javascript:') ||
        value.startsWith('mailto:') ||
        value.startsWith('tel:')
    );
}

function getLinkTargetPath(link) {
    const explicit = link.getAttribute('data-menu-match');
    const href = link.getAttribute('href');

    return normalizePath(explicit || href || '/');
}

function getLinkMatchMode(link) {
    const mode = String(link.getAttribute('data-menu-match-mode') || '').trim().toLowerCase();

    if (mode === 'prefix') return 'prefix';
    if (mode === 'exact') return 'exact';

    if (link.hasAttribute('data-menu-exact')) return 'exact';

    return 'exact';
}

function scoreLink(link, currentPath) {
    const href = link.getAttribute('href');

    if (isSkippableHref(href)) return -1;

    const targetPath = getLinkTargetPath(link);
    const matchMode = getLinkMatchMode(link);

    if (!targetPath) return -1;

    if (currentPath === targetPath) {
        return 100_000 + targetPath.length;
    }

    if (
        matchMode === 'prefix' &&
        targetPath !== '/' &&
        currentPath.startsWith(`${targetPath}/`)
    ) {
        return targetPath.length;
    }

    return -1;
}

function clearMenuState(root) {
    root.querySelectorAll(`${MENU_ITEM_SELECTOR}.${ACTIVE_CLASS}`).forEach((item) => {
        item.classList.remove(ACTIVE_CLASS);
    });

    root.querySelectorAll(`${MENU_ITEM_SELECTOR}.${OPEN_CLASS}`).forEach((item) => {
        item.classList.remove(OPEN_CLASS);
    });

    root.querySelectorAll('[aria-current="page"]').forEach((link) => {
        link.removeAttribute('aria-current');
    });

    root.querySelectorAll('.menu-toggle[aria-expanded="true"]').forEach((toggle) => {
        toggle.setAttribute('aria-expanded', 'false');
    });
}

function openParentMenus(root, menuItem) {
    let current = menuItem;

    while (current && current !== root) {
        const parentSubmenu = current.parentElement;

        if (!parentSubmenu) break;

        const parentItem = parentSubmenu.closest(MENU_ITEM_SELECTOR);

        if (!parentItem || !root.contains(parentItem) || parentItem === current) {
            break;
        }

        parentItem.classList.add(ACTIVE_CLASS, OPEN_CLASS);

        const toggle = parentItem.querySelector(':scope > .menu-link.menu-toggle');
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'true');
        }

        current = parentItem;
    }
}

export function activateSidebarNavigation() {
    const root = document.querySelector(ROOT_SELECTOR);
    if (!root) return;

    const currentPath = normalizePath(window.location.pathname || '/');

    clearMenuState(root);

    let bestLink = null;
    let bestScore = -1;

    root.querySelectorAll(MENU_LINK_SELECTOR).forEach((link) => {
        const score = scoreLink(link, currentPath);

        if (score > bestScore) {
            bestScore = score;
            bestLink = link;
        }
    });

    if (!bestLink || bestScore < 0) return;

    const activeItem = bestLink.closest(MENU_ITEM_SELECTOR);
    if (!activeItem) return;

    activeItem.classList.add(ACTIVE_CLASS);
    bestLink.setAttribute('aria-current', 'page');

    openParentMenus(root, activeItem);
}

function dispatchLocationChange() {
    window.dispatchEvent(new Event('rawnode:locationchange'));
}

function patchHistoryMethod(methodName) {
    const original = window.history[methodName];

    if (typeof original !== 'function') return;

    window.history[methodName] = function patchedHistoryMethod(...args) {
        const result = original.apply(this, args);
        dispatchLocationChange();
        return result;
    };
}

function bootSidebarNavigation() {
    activateSidebarNavigation();

    window.addEventListener('popstate', activateSidebarNavigation);
    window.addEventListener('hashchange', activateSidebarNavigation);
    window.addEventListener('rawnode:locationchange', activateSidebarNavigation);

    document.addEventListener('raw:page-loaded', activateSidebarNavigation);
    document.addEventListener('raw:updated', activateSidebarNavigation);

    if (!window.__rawnodeSidebarNavigationPatched) {
        window.__rawnodeSidebarNavigationPatched = true;

        patchHistoryMethod('pushState');
        patchHistoryMethod('replaceState');
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSidebarNavigation, { once: true });
} else {
    bootSidebarNavigation();
}