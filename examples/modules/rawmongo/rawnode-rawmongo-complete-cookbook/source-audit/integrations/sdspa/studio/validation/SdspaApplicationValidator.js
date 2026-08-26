'use strict';
import { SdspaLintReport } from './SdspaLintReport.js';
export class SdspaApplicationValidator {
  validate(application, context = {}) {
    const report = new SdspaLintReport();
    if (!application?.id) report.error('SDSPA_APPLICATION_ID_REQUIRED', 'Application ID is required.');
    if (!String(application?.basePath || '').startsWith('/')) report.error('SDSPA_APPLICATION_BASE_PATH_INVALID', 'Application base path must start with /.', { application: application?.id });
    for (const page of application?.pages || []) if (!context.pages?.has?.(String(page).toLowerCase())) report.error('SDSPA_APPLICATION_PAGE_MISSING', `Application references unknown page [${page}].`, { application: application?.id, page });
    for (const layout of application?.layouts || []) if (!context.layouts?.has?.(String(layout).toLowerCase())) report.error('SDSPA_APPLICATION_LAYOUT_MISSING', `Application references unknown layout [${layout}].`, { application: application?.id, layout });
    return report.toJSON();
  }
}
export default SdspaApplicationValidator;
