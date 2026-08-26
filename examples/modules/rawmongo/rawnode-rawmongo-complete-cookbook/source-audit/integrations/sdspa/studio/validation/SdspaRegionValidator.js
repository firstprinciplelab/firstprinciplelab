'use strict';
import { SdspaLintReport } from './SdspaLintReport.js';
export class SdspaRegionValidator {
  validate(region) {
    const report = new SdspaLintReport();
    if (!region?.id) report.error('SDSPA_REGION_ID_REQUIRED', 'Region ID is required.');
    if (!region?.selector || /[\0\r\n]/.test(region.selector)) report.error('SDSPA_REGION_SELECTOR_INVALID', 'Region selector is invalid.', { region: region?.id });
    if (!['replace', 'morph', 'preserve', 'remove'].includes(String(region?.mode || ''))) report.error('SDSPA_REGION_MODE_INVALID', 'Region mode is invalid.', { region: region?.id, mode: region?.mode });
    return report.toJSON();
  }
}
export default SdspaRegionValidator;
