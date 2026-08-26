'use strict';
import { freeze } from '../support/index.js';
export class LiveFormValidator {
  validate(definition) {
    const errors = [];
    const warnings = [];
    if (!['form', 'wizard'].includes(definition.type)) warnings.push({ code: 'not_form_definition' });
    const submit = Object.keys(definition.actions || {}).find((name) => ['submit', 'save', 'complete'].includes(name.toLowerCase()));
    if (!submit) errors.push({ code: 'submit_action_missing' });
    return freeze({ ok: errors.length === 0, errors, warnings, submitAction: submit || null });
  }
}
export default LiveFormValidator;
