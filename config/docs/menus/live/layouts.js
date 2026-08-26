'use strict';
// config/docs/menus/live/layouts.js
const PROFILE_NAMES = Object.freeze(['start','tutorial','concepts','components','props-actions','trees','views','browser','reactive','full-page','protocol','state-cluster','security-integrations','studio','production','cookbook-applications','internals-reference']);
const BASE = Object.freeze({
  layout: process.env.DOCS_LIVE_LAYOUT || 'layouts/docs',
  format: 'docs',
  target: process.env.DOCS_LIVE_TARGET || '#app',
  layoutTarget: process.env.DOCS_LIVE_LAYOUT_TARGET || '#rn-docs-layout',
  layoutOnSpa: true,
  morph: false,
  preserveScroll: true,
  titleStrategy: 'server',
});
export const LIVE_DOCS_LAYOUT_PROFILES = Object.freeze(Object.fromEntries(PROFILE_NAMES.map((name)=>[name,Object.freeze({ ...BASE, profile:name })])));
export function liveDocsLayout(name='start', overrides={}) { const profile=LIVE_DOCS_LAYOUT_PROFILES[name]||LIVE_DOCS_LAYOUT_PROFILES.start; return Object.freeze({ ...profile, ...overrides, profile:profile.profile }); }
export default liveDocsLayout;
