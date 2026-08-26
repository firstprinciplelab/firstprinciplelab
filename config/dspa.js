// config/sdspa.js
"use strict";

export default {
  enabled: true,

  // Default layout view (Laravel-like)
  layout: "layouts.app",

  // Target container to swap on navigation
  target: "#app",

  // When layout changes, swap the whole layout container (recommended convention)
  // Your layout should have: <div id="rn-layout" data-rn-layout="layouts.app">...</div>
  layoutTarget: "#rn-layout",

  // Navigation UX
  preserveScroll: true,
  morph: true,

  // If false, SPA navigations return ONLY the component HTML (faster, persistent layout)
  // If true, SPA navigations render the full layout (enables layout switching + head template payload)
  layoutOnSpa: true,

  // "server" uses server-provided title, "client" leaves title alone
  titleStrategy: "server", // server | client

  // Head handling: client will only apply tags that are explicitly marked (safe, no duplicates)
  // Add data-rn-head to tags you want swapped during SPA nav.
  head: {
    enabled: true,
    attr: "data-rn-head",      // mark tags in <head> that are “dynamic”
    manageAttr: "data-rn-spa-head", // internal marker for inserted tags
  },

  // Optional: middleware applied by default to Router.app()
  // (Executed inline by Router.app handler because Router lacks app/config at registration time)
  middleware: [],
};
