'use strict';
import { SdspaLintReport } from './SdspaLintReport.js';
export class SdspaLayoutValidator {
  validate(layout, context = {}) {
    const report = new SdspaLintReport();
    if (!layout?.id) report.error('SDSPA_LAYOUT_ID_REQUIRED', 'Layout ID is required.');
    if (!layout?.view) report.error('SDSPA_LAYOUT_VIEW_REQUIRED', 'Layout view is required.', { layout: layout?.id });
    if (layout?.target === layout?.pageTarget) report.error('SDSPA_LAYOUT_TARGET_COLLISION', 'Layout and page targets must be distinct.', { layout: layout?.id, selector: layout?.target });
    if (!String(layout?.target || '').trim()) report.error('SDSPA_LAYOUT_TARGET_REQUIRED', 'Layout target is required.', { layout: layout?.id });
    if (!String(layout?.pageTarget || '').trim()) report.error('SDSPA_LAYOUT_PAGE_TARGET_REQUIRED', 'Page target is required.', { layout: layout?.id });
    if (context.strict && layout?.security?.allowInlineScripts === true) report.error('SDSPA_LAYOUT_INLINE_SCRIPT_POLICY', 'Strict layouts cannot allow inline scripts.', { layout: layout?.id });
    return report.toJSON();
  }
}
export default SdspaLayoutValidator;
