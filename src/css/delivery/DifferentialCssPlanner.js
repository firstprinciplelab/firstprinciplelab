'use strict';

import { RouteCssChunker } from './RouteCssChunker.js';
import { ComponentCssChunker } from './ComponentCssChunker.js';
import { TenantCssChunker } from './TenantCssChunker.js';
import { ThemeCssChunker } from './ThemeCssChunker.js';
import { CapabilityCssPlanner } from './CapabilityCssPlanner.js';
import { makeChunk, ownerParts } from './support.js';
import { deepFreeze } from '../intelligence/support.js';

const COMPONENT_OWNER_KINDS = new Set(['component', 'live', 'view-component']);
const ROUTE_OWNER_KINDS = new Set(['route', 'view']);

export class DifferentialCssPlanner {
  constructor(options = {}) {
    this.manager = options.manager;
    // Public chunkers remain available for manifest/build tooling. The hot-path
    // plan uses a single-pass selector instead of materializing every group.
    this.routes = options.routes || new RouteCssChunker();
    this.components = options.components || new ComponentCssChunker();
    this.tenants = options.tenants || new TenantCssChunker();
    this.themes = options.themes || new ThemeCssChunker();
    this.capabilities = options.capabilities || new CapabilityCssPlanner();
    this.metrics = options.metrics || null;
    this.chunkCache = new Map();
  }

  plan(context = {}) {
    const sheets = this.manager?.sheets?.() || [];
    const requested = normalizeContext(context);
    const cached = new Set([
      ...(context.cachedHashes || []),
      ...(context.cached || []),
    ].map(String));
    const explicit = new Set((context.sheets || []).map(String));
    const selected = [];
    const omitted = [];

    for (const sheet of sheets) {
      const classification = classifySheet(sheet);
      const reasons = [];
      let admitted = false;

      if (explicit.has(String(sheet.id))) {
        admitted = true;
        reasons.push('explicit');
      } else if (classification.constraints === 0) {
        admitted = true;
        reasons.push(sheet.critical ? 'critical' : 'global');
      } else if (matchesAll(classification, requested)) {
        admitted = true;
        if (classification.route.length) reasons.push('route');
        if (classification.component.length) reasons.push('component');
        if (classification.tenant.length) reasons.push('tenant');
        if (classification.theme.length) reasons.push('theme');
        if (sheet.critical) reasons.push('critical');
      }

      if (!admitted) {
        omitted.push(sheet);
        continue;
      }

      selected.push({ sheet, reasons: [...new Set(reasons)] });
    }

    let chunks = selected.map(({ sheet, reasons }) => ({
      ...this._baseChunk(sheet),
      reasons,
      cached: cached.has(String(sheet.hash)) || cached.has(String(sheet.id)) || cached.has(`sheet:${sheet.id}`),
      href: context.resolveHref?.(sheet) || sheet.href || null,
    }));

    const capability = this.capabilities.plan(chunks, requested.capabilities);
    chunks = capability.selected;
    const inline = chunks.filter((chunk) => chunk.critical && chunk.cached !== true && context.inlineCritical !== false);
    const fetch = chunks.filter((chunk) => !inline.includes(chunk) && chunk.cached !== true);
    const cachedChunks = chunks.filter((chunk) => chunk.cached === true);

    const result = deepFreeze({
      context: {
        routes: [...requested.route],
        components: [...requested.component],
        tenants: [...requested.tenant],
        themes: [...requested.theme],
        capabilities: [...requested.capabilities],
      },
      inline,
      fetch,
      cached: cachedChunks,
      denied: capability.denied,
      omitted: omitted.map((sheet) => sheet.id),
      bytes: inline.concat(fetch).reduce((sum, chunk) => sum + chunk.bytes, 0),
      omittedBytes: omitted.reduce((sum, sheet) => sum + Number(sheet.bytes || 0), 0),
      selected: chunks,
    });
    this.metrics?.record?.(result);
    return result;
  }

  _baseChunk(sheet) {
    const signature = [
      sheet.hash,
      sheet.owner || '',
      sheet.media || '',
      (sheet.capabilities || []).join('\u0000'),
      sheet.href || '',
    ].join('\u0001');
    const cached = this.chunkCache.get(String(sheet.id));
    if (cached?.signature === signature) return cached.chunk;
    const chunk = makeChunk(`sheet:${sheet.id}`, [sheet], {
      sheetId: sheet.id,
      owner: sheet.owner,
      media: sheet.media,
      capabilities: sheet.capabilities || [],
    });
    this.chunkCache.set(String(sheet.id), { signature, chunk });
    return chunk;
  }
}

function normalizeContext(context) {
  return {
    route: setOf(context.routes ?? context.route),
    component: setOf(context.components ?? context.component),
    tenant: setOf(context.tenants ?? context.tenant),
    theme: setOf(context.themes ?? context.theme),
    capabilities: [...setOf(context.capabilities)],
  };
}

function classifySheet(sheet) {
  const owner = ownerParts(sheet.owner);
  const route = valuesOf(
    ROUTE_OWNER_KINDS.has(owner.kind) ? owner.value : null,
    sheet.route,
    sheet.routes,
  );
  const component = valuesOf(
    COMPONENT_OWNER_KINDS.has(owner.kind) ? owner.value : null,
    sheet.component,
    sheet.components,
  );
  const tenant = valuesOf(owner.kind === 'tenant' ? owner.value : null, sheet.tenant, sheet.tenants);
  const theme = valuesOf(owner.kind === 'theme' ? owner.value : null, sheet.theme, sheet.themes);
  return {
    route,
    component,
    tenant,
    theme,
    constraints: Number(route.length > 0) + Number(component.length > 0) + Number(tenant.length > 0) + Number(theme.length > 0),
  };
}

function matchesAll(classification, requested) {
  return matchesDimension(classification.route, requested.route)
    && matchesDimension(classification.component, requested.component)
    && matchesDimension(classification.tenant, requested.tenant)
    && matchesDimension(classification.theme, requested.theme);
}

function matchesDimension(required, available) {
  if (!required.length) return true;
  if (!available.size) return false;
  return required.some((value) => available.has(value));
}

function valuesOf(...values) {
  return [...new Set(values.flatMap((value) => Array.isArray(value) ? value : value == null ? [] : [value]).map(String).filter(Boolean))];
}

function setOf(value) {
  return new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String).filter(Boolean));
}

export default DifferentialCssPlanner;
