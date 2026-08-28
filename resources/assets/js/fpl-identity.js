'use strict';

const forms = document.querySelectorAll('[data-fpl-idempotent-form]');
for (const form of forms) {
  form.addEventListener('submit', () => {
    const button = form.querySelector('button[type="submit"]');
    if (!button || button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
  });
}
