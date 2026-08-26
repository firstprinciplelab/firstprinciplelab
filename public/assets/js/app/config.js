'use strict';

// resources/assets/js/app/config.js
export const frontendConfig = Object.freeze({
  profile: document.documentElement.dataset.environment === 'production' ? 'production' : 'development',
  environment: document.documentElement.dataset.environment || 'development',
  basePath: document.documentElement.dataset.frontendBase || '/app',
  outlet: '#app',
  navigationTimeoutMs: 15000,
});
