'use strict';

function controls(form, field) {
  const escaped = globalThis.CSS?.escape ? CSS.escape(field) : field.replace(/["\\]/g, '\\$&');
  return [...(form?.querySelectorAll?.(`[name="${escaped}"]`) || [])];
}

export class NativeConstraintBridge {
  constructor(options = {}) { this.enabled = options.enabled !== false; this.customValidity = options.customValidity !== false; }
  apply(form, compiled) {
    if (!this.enabled || !form) return 0;
    let count = 0;
    for (const field of compiled.fields || []) {
      if (field.wildcard) continue;
      for (const element of controls(form, field.field)) { this.applyField(element, field); count++; }
    }
    return count;
  }
  applyField(element, field) {
    const attributes = new Map();
    if (field.operations.some((operation) => operation.name === 'required')) attributes.set('required', '');
    if (field.type === 'number' || field.type === 'integer') attributes.set('inputmode', 'numeric');
    for (const operation of field.operations) {
      if (operation.deferred) continue;
      if (operation.name === 'minLength') attributes.set('minlength', String(operation.args[0]));
      else if (operation.name === 'maxLength') attributes.set('maxlength', String(operation.args[0]));
      else if (operation.name === 'min') attributes.set('min', String(operation.args[0]));
      else if (operation.name === 'max') attributes.set('max', String(operation.args[0]));
      else if (operation.name === 'regex' && operation.args[0] instanceof RegExp) attributes.set('pattern', operation.args[0].source);
      else if (operation.name === 'isEmail') attributes.set('type', 'email');
      else if (operation.name === 'isURL') attributes.set('type', 'url');
    }
    for (const [name, value] of attributes) { try { value === '' ? element.setAttribute(name, '') : element.setAttribute(name, value); } catch {} }
  }
  setValidity(element, messages = []) {
    if (!element) return;
    const invalid = messages.length > 0;
    try { element.setAttribute('aria-invalid', invalid ? 'true' : 'false'); } catch {}
    if (this.customValidity && typeof element.setCustomValidity === 'function') element.setCustomValidity(messages[0] || '');
  }
}

export default NativeConstraintBridge;
