'use strict';

const INSTANCES = new WeakMap();

export function installValidatorDirectives(options = {}) {
  const register = options.registerDirective || globalThis.RawNode?.reactive?.registerDirective || globalThis.rawnode?.reactive?.registerDirective;
  if (typeof register !== 'function') return { installed: false, reason: 'directive-registry-unavailable' };
  const runtime = options.runtime || globalThis.RawNode?.validator || globalThis.rawnode?.validator;
  if (!runtime) return { installed: false, reason: 'validator-runtime-unavailable' };

  register('validate', () => ({
    mount(element, value, args = {}) {
      const form = element.tagName === 'FORM' ? element : element.closest?.('form');
      if (!form) return;
      const schemaId = args.arg || value || form.dataset.rnValidator || form.getAttribute('data-validator');
      if (schemaId && !form.dataset.rnValidator) form.dataset.rnValidator = String(schemaId);
      const controller = runtime.createForm(form, { schemaId, mode: args.mod?.authoritative ? 'authoritative' : args.mod?.local ? 'local' : undefined });
      INSTANCES.set(form, controller);
      return () => { if (INSTANCES.get(form) === controller) { runtime.detachForm(form); INSTANCES.delete(form); } };
    },
  }));

  register('validate-field', () => ({
    mount(element, value, args = {}) {
      const form = element.closest?.('form');
      if (!form) return;
      const controller = INSTANCES.get(form) || runtime.forms?.get?.(form);
      const field = args.arg || value || element.name;
      if (!controller || !field) return;
      const event = args.mod?.blur ? 'blur' : 'input';
      const handler = () => void controller.validateField(String(field), { source: `directive:${event}` });
      element.addEventListener(event, handler);
      return () => element.removeEventListener(event, handler);
    },
  }));

  return { installed: true, directives: ['validate', 'validate-field'] };
}

export function validatorFormState(form) {
  const controller = INSTANCES.get(form) || globalThis.RawNode?.validator?.forms?.get?.(form) || null;
  return controller?.snapshot?.() || null;
}
