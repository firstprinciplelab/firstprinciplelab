'use strict';
import { SdspaLintReport } from './SdspaLintReport.js';
export class SdspaModuleValidator {
  validate(module, context = {}) {
    const report = new SdspaLintReport();
    if (!module?.id) report.error('SDSPA_MODULE_ID_REQUIRED', 'Module ID is required.');
    if (!module?.specifier) report.error('SDSPA_MODULE_SPECIFIER_REQUIRED', 'Module specifier is required.', { module: module?.id });
    if (module?.required && (!module?.mount || !module?.unmount)) report.error('SDSPA_MODULE_LIFECYCLE_REQUIRED', 'Required page modules must declare mount and unmount hooks.', { module: module?.id });
    if (context.allowedPrefixes?.length && !context.allowedPrefixes.some((prefix) => String(module?.specifier || '').startsWith(prefix))) report.error('SDSPA_MODULE_PREFIX_DENIED', 'Module specifier is outside approved prefixes.', { module: module?.id, specifier: module?.specifier });
    return report.toJSON();
  }
}
export default SdspaModuleValidator;
