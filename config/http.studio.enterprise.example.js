'use strict';

export default Object.freeze({
  enabled: true,
  profile: 'enterprise',
  strict: true,
  discovery: true,
  discoveryPaths: Object.freeze([
    'app/Http',
    'resources/http-studio/definitions',
    'resources/http-studio/stories',
    'resources/http-studio/scenarios',
  ]),
  sourceDirectories: Object.freeze([
    'app/Http',
    'routes/http',
    'resources/assets/js/http',
    'resources/http-studio',
  ]),
  manifest: Object.freeze({
    path: 'storage/framework/http-studio/manifests/http-studio.json',
    clientPath: 'resources/assets/js/http/generated/http.routes.manifest.js',
    contractPath: 'storage/framework/http-studio/manifests/contracts.json',
    required: false,
    verifyOnBoot: false,
    requireSignature: false,
  }),
  openapi: Object.freeze({
    enabled: true,
    path: 'storage/framework/http-studio/openapi/openapi.json',
    title: process.env.APP_NAME || 'RawNode HTTP API',
    version: '1.0.0',
  }),
  lifecycle: Object.freeze({
    allowListen: false,
    allowServerCreate: false,
    allowTransportStart: false,
    allowTransportAutoStart: false,
    allowControlPlaneListener: false,
    allowBackgroundAutoStart: false,
  }),
});
