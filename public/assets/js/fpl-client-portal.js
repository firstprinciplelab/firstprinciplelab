'use strict';

document.documentElement.classList.remove('fpl-client-no-js');
document.documentElement.classList.add('fpl-client-js');

for (const form of document.querySelectorAll('[data-client-form]')) {
  form.addEventListener('submit', () => {
    const button = form.querySelector('button[type="submit"]');
    if (!button || button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.dataset.originalText = button.textContent;
    button.textContent = 'Submitting…';
  });
}

window.addEventListener('pageshow', () => {
  for (const button of document.querySelectorAll('[data-client-form] button[type="submit"]')) {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    if (button.dataset.originalText) button.textContent = button.dataset.originalText;
  }
});
