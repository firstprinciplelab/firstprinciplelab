'use strict';

const BOOT = Symbol.for('FirstPrincipleLab.Files.Boot');
if (!globalThis[BOOT]) {
  globalThis[BOOT] = true;

  document.addEventListener('change', (event) => {
    const input = event.target?.closest?.('[data-file-input]');
    if (!input) return;
    const file = input.files?.[0] || null;
    const summary = input.closest('[data-file-drop]')?.querySelector('[data-file-summary]');
    if (!summary) return;
    summary.textContent = file
      ? `${file.name} · ${formatBytes(file.size)} · ${file.type || 'unknown type'}`
      : 'No file selected.';
  });

  document.addEventListener('submit', (event) => {
    const form = event.target?.closest?.('[data-file-upload-form], [data-sensitive-submit]');
    if (!form || form.dataset.submitting === 'true') return;
    form.dataset.submitting = 'true';
    const button = form.querySelector('button[type="submit"]');
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.dataset.originalText = button.textContent;
      button.textContent = 'Processing…';
    }
  });

  globalThis.addEventListener('pageshow', () => {
    for (const form of document.querySelectorAll('[data-file-upload-form], [data-sensitive-submit]')) {
      delete form.dataset.submitting;
      const button = form.querySelector('button[type="submit"]');
      if (!button) continue;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      if (button.dataset.originalText) button.textContent = button.dataset.originalText;
    }
  });
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let amount = bytes / 1024;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index += 1; }
  return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[index]}`;
}
