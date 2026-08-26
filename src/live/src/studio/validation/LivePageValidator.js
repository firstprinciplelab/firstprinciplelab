'use strict';
import { freeze } from '../support/index.js';
export class LivePageValidator {
  validate(definition) {
    const errors = [];
    const warnings = [];
    if (!['page', 'layout'].includes(definition.type)) warnings.push({ code: 'not_page_definition' });
    if (!definition.page?.target) errors.push({ code: 'page_target_missing' });
    if (definition.page?.sdspa && !definition.layout) warnings.push({ code: 'sdspa_layout_missing' });
    return freeze({ ok: errors.length === 0, errors, warnings });
  }
}
export default LivePageValidator;
