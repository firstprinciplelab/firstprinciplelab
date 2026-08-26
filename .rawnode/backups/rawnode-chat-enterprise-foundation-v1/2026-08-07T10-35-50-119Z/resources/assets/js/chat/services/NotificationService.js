'use strict';

export default class NotificationService {
  constructor() {
    this.toast = null;
    this.fallbackTimer = null;
  }

  show(message, options = {}) {
    const element = document.getElementById('rn-chat-toast');
    const body = element?.querySelector('[data-chat-toast-message]');
    if (!element || !body) return;

    body.textContent = String(message || 'Chat operation failed.');
    element.classList.toggle('text-bg-danger', options.level === 'error');
    element.classList.toggle('text-bg-success', options.level === 'success');

    const delay = Math.max(250, Number(options.delay) || 5_000);
    const BootstrapToast = globalThis.bootstrap?.Toast;
    if (BootstrapToast) {
      this.toast = BootstrapToast.getOrCreateInstance(element, { delay });
      this.toast.show();
      return;
    }

    clearTimeout(this.fallbackTimer);
    element.classList.add('show');
    this.fallbackTimer = setTimeout(() => {
      element.classList.remove('show');
      this.fallbackTimer = null;
    }, delay);
  }

  destroy() {
    clearTimeout(this.fallbackTimer);
    this.fallbackTimer = null;
    try { this.toast?.dispose?.(); } catch {}
    this.toast = null;
  }
}
