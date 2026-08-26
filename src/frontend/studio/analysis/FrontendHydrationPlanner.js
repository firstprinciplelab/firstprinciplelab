'use strict';

import { deepFreeze } from '../support/index.js';

const STRATEGIES = new Set(['immediate', 'visible', 'idle', 'interaction', 'manual', 'never']);

export class FrontendHydrationPlanner {
  plan(files = [], options = {}) {
    const boundaries = [];
    const issues = [];
    for (const file of files) {
      const metadata = file.metadata || {};
      for (const name of metadata.islandSelectors || []) {
        const strategy = metadata.hydrationStrategies?.[0] || options.defaultStrategy || 'visible';
        boundaries.push(Object.freeze({ file: file.path, name, strategy, kind: 'island' }));
        if (!STRATEGIES.has(strategy)) issues.push(Object.freeze({ level: 'error', code: 'hydration-strategy-invalid', file: file.path, name, strategy }));
      }
      if (file.kind === 'page' && (metadata.exportsMount || metadata.exportsUnmount)) {
        boundaries.push(Object.freeze({ file: file.path, name: metadata.pageName || file.path, strategy: 'manual', kind: 'page', mount: metadata.exportsMount, unmount: metadata.exportsUnmount }));
        if (metadata.exportsMount && !metadata.exportsUnmount) issues.push(Object.freeze({ level: 'error', code: 'page-unmount-missing', file: file.path, message: 'Page exports mount() but not unmount().' }));
      }
    }
    const totals = Object.freeze({ boundaries: boundaries.length, islands: boundaries.filter((item) => item.kind === 'island').length, pages: boundaries.filter((item) => item.kind === 'page').length });
    return deepFreeze({ ok: !issues.some((item) => item.level === 'error'), totals, boundaries, issues });
  }
}
export { STRATEGIES as FRONTEND_HYDRATION_STRATEGIES };
export default FrontendHydrationPlanner;
