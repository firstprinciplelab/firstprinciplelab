'use strict';

(function () {
  function ensureBanner() {
    let el = document.getElementById('mav-offline-banner');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'mav-offline-banner';
    el.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:1080;display:none;border-radius:12px;padding:12px 16px;background:#2f2b3d;color:#fff;box-shadow:0 8px 24px rgba(47,43,61,.2);font:600 14px system-ui;';
    document.body.appendChild(el);
    return el;
  }

  function showBanner(message, type) {
    const el = ensureBanner();
    el.textContent = message;
    el.style.background = type === 'success' ? '#28c76f' : type === 'warning' ? '#ff9f43' : '#2f2b3d';
    el.style.display = 'block';
    window.clearTimeout(el.__hideTimer);
    el.__hideTimer = window.setTimeout(() => { el.style.display = navigator.onLine ? 'none' : 'block'; }, type === 'success' ? 3500 : 7000);
  }

  function updateNetworkState() {
    if (!navigator.onLine) showBanner('Offline mode: sales will be saved on this device and synced later.', 'warning');
    else showBanner('Back online. Syncing pending Mama Africa orders...', 'success');
  }

  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      return reg;
    } catch (err) {
      console.warn('[Mama Africa PWA] Service worker registration failed:', err);
    }
  }

  async function warmProductCatalog() {
    if (!window.MAVOfflineAPI) return;
    try {
      await window.MAVOfflineAPI.getJSON('/admin/sales/products', { productCatalog: true });
    } catch (err) {
      console.warn('[Mama Africa PWA] Product catalog warm failed:', err);
    }
  }

  function installPrompt() {
    let deferred = null;
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      deferred = event;
      window.dispatchEvent(new CustomEvent('mav:pwa-install-ready'));
    });

    window.MAVInstallPWA = async function () {
      if (!deferred) return false;
      deferred.prompt();
      const choice = await deferred.userChoice;
      deferred = null;
      return choice?.outcome === 'accepted';
    };
  }

  window.addEventListener('online', () => {
    updateNetworkState();
    window.MAVOfflineAPI?.flush?.();
    warmProductCatalog();
  });
  window.addEventListener('offline', updateNetworkState);

  window.addEventListener('mav:queue-updated', () => showBanner('Order saved offline. It will sync automatically.', 'warning'));
  window.addEventListener('mav:queue-flushed', (event) => {
    const synced = event.detail?.synced || 0;
    if (synced > 0) showBanner(`${synced} offline order${synced === 1 ? '' : 's'} synced successfully.`, 'success');
  });

  document.addEventListener('DOMContentLoaded', async () => {
    installPrompt();
    await registerServiceWorker();
    updateNetworkState();
    warmProductCatalog();
    window.setInterval(() => window.MAVOfflineAPI?.flush?.(), 30000);
  });
})();
