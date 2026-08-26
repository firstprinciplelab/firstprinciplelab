'use strict';

import { SdspaLintReport } from './SdspaLintReport.js';
import {
  SDSPA_VIEW_FORMATS,
  resolveSdspaViewFormat,
} from '../../core/SdspaViewFormat.js';

export class SdspaPageValidator {
  validate(page, context = {}) {
    const report = new SdspaLintReport();
    if (!page?.id) report.error('SDSPA_PAGE_ID_REQUIRED', 'Page ID is required.');
    if (!String(page?.path || '').startsWith('/')) report.error('SDSPA_PAGE_PATH_INVALID', 'Page path must start with /.', { page: page?.id });
    if (!page?.view) report.error('SDSPA_PAGE_VIEW_REQUIRED', 'Page view is required.', { page: page?.id });

    const format = String(page?.format || 'rnv');
    if (![...SDSPA_VIEW_FORMATS, 'auto'].includes(format)) {
      report.error(
        'SDSPA_PAGE_VIEW_FORMAT_INVALID',
        `Page view format must be one of: ${[...SDSPA_VIEW_FORMATS, 'auto'].join(', ')}.`,
        { page: page?.id, format },
      );
    }

    if ([...SDSPA_VIEW_FORMATS, 'auto'].includes(format) && page?.view) {
      try {
        resolveSdspaViewFormat({ format }, page.view, { format: 'rnv' });
      } catch (error) {
        report.error(
          error?.code || 'SDSPA_PAGE_VIEW_FORMAT_CONFLICT',
          error?.message || 'Page view format conflicts with the view source.',
          { page: page?.id, format, view: page.view },
        );
      }
    }

    if (!page?.target || /[\0\r\n]/.test(page.target)) report.error('SDSPA_PAGE_TARGET_INVALID', 'Page target selector is invalid.', { page: page?.id });
    if (!page?.layoutTarget || /[\0\r\n]/.test(page.layoutTarget)) report.error('SDSPA_LAYOUT_TARGET_INVALID', 'Layout target selector is invalid.', { page: page?.id });
    if (page?.security?.sameOrigin === false && context.strict) report.error('SDSPA_PAGE_SAME_ORIGIN_REQUIRED', 'Strict SDSPA pages must use same-origin navigation.', { page: page.id });
    if (page?.security?.allowInlineScripts === true && context.strict) report.error('SDSPA_PAGE_INLINE_SCRIPT_POLICY', 'Strict SDSPA pages cannot allow inline scripts.', { page: page.id });
    return report.toJSON();
  }
}

export default SdspaPageValidator;
