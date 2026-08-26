'use strict';

// config/docs/menus/primitives/index.js

import {
  createDocsMenuBuilder,
  finalizeDocsMenu,
} from '../menu-utils.js';

import {
  RAWNODE_PRIMITIVE_GROUPS,
  RAWNODE_PRIMITIVE_MODULES,
  RAWNODE_PRIMITIVE_SLUGS,
  rawNodePrimitiveModule,
  rawNodePrimitiveModulesByGroup,
} from './catalog.js';

function csv(value) {
  if (Array.isArray(value)) return value.map(String).map((v) => v.trim()).filter(Boolean);
  return String(value || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizeSet(values) {
  const out = new Set();
  for (const value of csv(values)) {
    const module = rawNodePrimitiveModule(value);
    if (module) out.add(module.slug);
  }
  return out;
}

function normalizeOverrides(overrides = {}) {
  const out = Object.create(null);
  for (const [key, value] of Object.entries(overrides || {})) {
    const module = rawNodePrimitiveModule(key);
    if (module && value && typeof value === 'object') out[module.slug] = value;
  }
  return out;
}

function sortGroups() {
  return Object.entries(RAWNODE_PRIMITIVE_GROUPS)
    .sort(([, a], [, b]) => a.order - b.order || a.label.localeCompare(b.label));
}

function assertCompletePrimitiveMenu(items) {
  const found = new Set();

  function visit(nodes) {
    for (const node of nodes || []) {
      if (node?.primitiveModule === true && node.moduleSlug) {
        found.add(node.moduleSlug);
      }
      if (Array.isArray(node?.children)) visit(node.children);
    }
  }

  visit(items);

  const missing = RAWNODE_PRIMITIVE_SLUGS.filter((slug) => !found.has(slug));
  if (missing.length) {
    const error = new Error(
      `Primitive-module menu is incomplete. Missing: ${missing.join(', ')}.`,
    );
    error.code = 'RAWNODE_PRIMITIVE_MENU_INCOMPLETE';
    error.details = { missing, found: [...found] };
    throw error;
  }
}

/**
 * Build the complete RawNode primitive-module directory for the docs home.
 *
 * All 37 modules are visible by default. Publication controls are available,
 * but callers must opt into them explicitly.
 */
export function createPrimitiveModulesMenu(options = {}) {
  const version = String(
    options.version || process.env.DOCS_VERSION || '1.x',
  ).trim();

  const basePath =
    options.basePath ||
    process.env.DOCS_BASE_PATH ||
    `/docs/${version}`;

  const showAll = options.showAll !== false;
  const respectEnvironment = options.respectEnvironment === true;

  const hidden = showAll
    ? new Set()
    : normalizeSet([
        ...(csv(options.hiddenModules)),
        ...(respectEnvironment
          ? csv(process.env.DOCS_PRIMITIVE_HIDDEN_MODULES)
          : []),
      ]);

  const disabled = showAll
    ? normalizeSet(options.disabledModules)
    : normalizeSet([
        ...(csv(options.disabledModules)),
        ...(respectEnvironment
          ? csv(process.env.DOCS_PRIMITIVE_DISABLED_MODULES)
          : []),
      ]);

  const overrides = normalizeOverrides(options.moduleOverrides);
  const { link, group } = createDocsMenuBuilder({ basePath });

  const groups = sortGroups().map(([groupKey, groupMeta]) => {
    const children = rawNodePrimitiveModulesByGroup(groupKey)
      .filter((module) => !hidden.has(module.slug))
      .map((module) => {
        const override = overrides[module.slug] || {};
        const node = link(
          module.id,
          override.label || module.label,
          override.href || override.path || module.slug,
          {
            icon: override.icon || module.icon,
            description: override.description || module.description,
            badge: override.badge ?? module.badge,
            badgeTone: override.badgeTone ?? module.badgeTone,
            keywords: [
              module.packageName,
              module.slug,
              ...(module.keywords || []),
              ...(module.aliases || []),
              ...(override.keywords || []),
            ],
            disabled:
              override.disabled === true ||
              disabled.has(module.slug),
            hidden: override.hidden === true,
            matchDescendants: true,
          },
        );

        return {
          ...node,
          primitiveModule: true,
          moduleSlug: module.slug,
          packageName: module.packageName,
          moduleGroup: module.group,
        };
      });

    return group(groupMeta.id, groupMeta.label, {
      icon: groupMeta.icon,
      description: groupMeta.description,
      children,
      matchDescendants: true,
    });
  });

  const menu = finalizeDocsMenu(groups, { maxDepth: 4 });

  if (showAll) assertCompletePrimitiveMenu(menu);

  return menu;
}

export const RAWNODE_PRIMITIVE_MODULE_MENU = createPrimitiveModulesMenu({
  showAll: true,
  respectEnvironment: false,
});

export const RAWNODE_PRIMITIVE_COUNT = RAWNODE_PRIMITIVE_MODULES.length;

export function flattenPrimitiveMenu(items, out = []) {
  for (const item of items || []) {
    if (item?.primitiveModule === true) out.push(item);
    if (Array.isArray(item?.children)) flattenPrimitiveMenu(item.children, out);
  }
  return out;
}

export {
  RAWNODE_PRIMITIVE_GROUPS,
  RAWNODE_PRIMITIVE_MODULES,
  RAWNODE_PRIMITIVE_SLUGS,
  rawNodePrimitiveModule,
};

export default RAWNODE_PRIMITIVE_MODULE_MENU;
