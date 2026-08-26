'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaFormValidator {
  validate(form = {}) {
    const issues = [];
    if (!form.id) issues.push({ level: 'error', code: 'SDSPA_FORM_ID_REQUIRED', message: 'Form id is required.' });
    if (!form.action || !String(form.action).startsWith('/')) issues.push({ level: 'error', code: 'SDSPA_FORM_ACTION_INVALID', message: 'Form action must be an application-relative path.', form: form.id || null });
    if (!['GET','POST','PUT','PATCH','DELETE'].includes(String(form.method || '').toUpperCase())) issues.push({ level: 'error', code: 'SDSPA_FORM_METHOD_INVALID', message: 'Form method is unsupported.', form: form.id || null });
    if (form.multipart && form.intercept) issues.push({ level: 'warning', code: 'SDSPA_MULTIPART_INTERCEPTION_REVIEW', message: 'Multipart interception should remain disabled unless an explicit upload coordinator owns it.', form: form.id || null });
    return deepFreeze({ ok: !issues.some((entry) => entry.level === 'error'), issues });
  }
}
export default SdspaFormValidator;
