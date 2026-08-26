'use strict';

import { effect } from '#reactivity';
import { appStore } from '#rmvc/store/appStore.js';
import { Project } from '#rmvc/models/Project.js';
import { installProjectTransport } from '#rmvc/core/projectTransport.js';
import { installVuexyBridge, applyTheme } from '#rmvc/core/vuexy.js';
import { installToastStack } from '#rmvc/core/toasts.js';
import { RmvcRealtime } from '#rmvc/realtime/socket.js';
import { createRmvcRouter } from '#rmvc/routes/web.js';

const html = document.documentElement;
const apiMode = html.dataset.rmvcApiMode || 'http';
const realtimeEnabled = html.dataset.rmvcRealtime === 'true';

installProjectTransport(Project, apiMode);

const realtime = new RmvcRealtime({
  enabled: realtimeEnabled,
  store: appStore,
}).start();

const application = createRmvcRouter({
  store: appStore,
  realtime,
  logger: console,
});

const { router } = application;
const disposeVuexy = installVuexyBridge(router, appStore);
const disposeToasts = installToastStack(appStore);

const theme = appStore.select('theme');
const density = appStore.select('density');
const sidebarCollapsed = appStore.select('sidebarCollapsed');

const stopShellEffects = effect(() => {
  applyTheme(theme());
  html.classList.toggle('layout-compact', density() === 'compact');
  html.classList.toggle('layout-menu-collapsed', sidebarCollapsed() === true);
});

router.start();

const initial = await router.resolve(location.href, 'GET', {
  source: 'initial',
  history: 'replace',
  replace: true,
});

if (!initial?.ok) {
  console.warn('[RawNode RMVC] Initial route did not commit.', initial);
}

const runtime = {
  store: appStore,
  model: Project,
  realtime,
  ...application,
  async close(reason = 'pagehide') {
    stopShellEffects?.();
    disposeToasts?.();
    disposeVuexy?.();
    realtime.close();
    await Project.close(reason);
    await application.close(reason);
    await appStore.close(reason);
  },
};

globalThis.RawNodeRMVC = runtime;

window.addEventListener('pagehide', () => {
  void runtime.close('pagehide');
}, { once: true });

export default runtime;
