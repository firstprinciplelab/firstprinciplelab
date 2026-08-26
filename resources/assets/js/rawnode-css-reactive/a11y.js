"use strict";
// resources/assets/js/rawnode-css-reactive/a11y.js

let _uid = 0;

export function uid(prefix = "rn") {
  _uid += 1;
  const rand =
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${_uid}-${rand}`;
}

export function ensureId(el, prefix = "rn") {
  if (!el || !el.getAttribute || !el.setAttribute) return null;
  const existing = el.getAttribute("id");
  if (existing) return existing;
  const id = uid(prefix);
  try { el.setAttribute("id", id); } catch {}
  return id;
}

export function tokens(str) {
  if (!str) return [];
  return String(str).trim().split(/\s+/g).filter(Boolean);
}

export function toBool(v) {
  if (typeof v === "function") return !!v();
  if (v == null) return null; // "unset"
  return !!v;
}

export function setAriaListAttr(el, name, nextTokens) {
  if (!el || !el.setAttribute) return;
  const clean = Array.from(new Set(nextTokens)).filter(Boolean);
  if (!clean.length) el.removeAttribute(name);
  else el.setAttribute(name, clean.join(" "));
}
