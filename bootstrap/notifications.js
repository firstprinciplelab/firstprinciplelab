'use strict';

import { bootNotificationRuntime } from '../app/Notifications/Runtime/NotificationRuntime.js';

export default async function bootFirstPrincipleLabNotifications(options = {}) {
  const runtime = await bootNotificationRuntime(options);
  const app = options.app || options.application || options.institutional?.bindings?.app || null;
  bindInstance(app, 'notifications', runtime);
  bindInstance(app, 'notifications.runtime', runtime);
  bindInstance(app, 'notifications.worker', runtime.worker);
  bindInstance(app, 'notifications.repository', runtime.repository);
  bindInstance(app, 'notifications.service', runtime.service);
  bindInstance(app, 'notifications.queue', runtime.queue);
  bindInstance(app, 'notifications.operations', runtime.operations);
  return runtime;
}

function bindInstance(app, key, value) {
  if (!app) return false;
  try {
    if (typeof app.instance === 'function') { app.instance(key, value); return true; }
    if (typeof app.singleton === 'function') { app.singleton(key, () => value); return true; }
    if (typeof app.bind === 'function') { app.bind(key, () => value); return true; }
  } catch {}
  return false;
}
