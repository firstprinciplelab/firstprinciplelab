"use strict";

// routes/web.js

import { Router } from "#Router";



Router.spa('/pages-account-settings-account', 'pages.pages-account-settings-account', {
  name: 'pages-account-settings-account',
  layout: 'layouts.app',
  title: 'About RawNode',
  type: 'markdown',
  target: '#app',
  layoutTarget: '#rn-layout'
});

Router.spa('/pages-account-settings-security', 'pages.pages-account-settings-security', {
  name: 'pages-account-settings-security',
  layout: 'layouts.app',
  title: 'Reports RawNode',
  target: '#app',
  layoutTarget: '#rn-layout',
});



Router.spa('/pages-account-settings-billing', 'pages.pages-account-settings-billing', {
  name: 'pages-account-settings-billing',
  layout: 'layouts.app',
  title: 'Reports RawNode',
  target: '#app',
  layoutTarget: '#rn-layout',
});

Router.spa('/pages-account-settings-notifications', 'pages.pages-account-settings-notifications', {
  name: 'pages-account-settings-notifications',
  layout: 'layouts.app',
  title: 'Reports RawNode',
  target: '#app',
  layoutTarget: '#rn-layout',
});


Router.spa('/pages-account-settings-connections', 'pages.pages-account-settings-connections', {
  name: 'pages-account-settings-connections',
  layout: 'layouts.app',
  title: 'Account RawNode',
  target: '#app',
  layoutTarget: '#rn-layout',
});

export default Router;
