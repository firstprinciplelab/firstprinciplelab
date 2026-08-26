"use strict";
export const bindings = {};
const __rv_esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const __rv_raw = (ctx, value, context = "html") => (ctx && ctx.$security && typeof ctx.$security.raw === "function") ? ctx.$security.raw(value, { context }) : (value ?? "");
bindings.textExprs = Object.create(null);
bindings.htmlExprs = Object.create(null);
bindings.eventFns = Object.create(null);
bindings.bindFns = Object.create(null);
bindings.modelFns = Object.create(null);
