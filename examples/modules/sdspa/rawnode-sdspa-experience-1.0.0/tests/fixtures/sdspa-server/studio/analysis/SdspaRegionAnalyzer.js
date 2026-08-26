'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaRegionAnalyzer {
  analyze(regions = []) {
    const selectors = new Map(); const issues = [];
    for (const region of regions) {
      const selector = String(region.selector || '');
      if (!selector || /[\0\r\n]/.test(selector)) issues.push({ level: 'error', code: 'SDSPA_REGION_SELECTOR_INVALID', region: region.id || region.name, selector });
      const owner = String(region.owner || `sdspa:region:${region.id || region.name}`);
      const current = selectors.get(selector);
      if (current && current.owner !== owner) issues.push({ level: 'error', code: 'SDSPA_REGION_OWNER_CONFLICT', selector, owners: [current.owner, owner] });
      else selectors.set(selector, { owner, region: region.id || region.name });
    }
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), issues, selectors: Object.fromEntries(selectors) });
  }
}
export default SdspaRegionAnalyzer;
