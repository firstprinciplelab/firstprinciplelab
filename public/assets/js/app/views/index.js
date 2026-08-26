'use strict';

// resources/assets/js/app/views/index.js
import renderHome from './home/index.js';

const views = new Map([['home.index', renderHome]]);

export function registerViews(runtime) {
  runtime?.provide?.('frontend.views', views);
  return views;
}

export function resolveView(name) {
  const view = views.get(String(name));
  if (!view) throw new Error(`Frontend view not registered: ${name}`);
  return view;
}
