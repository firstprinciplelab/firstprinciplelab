"use strict";
// resources/assets/js/rawnode-css-reactive/mount.js

import { rnField } from "./field.js";
import { rnFieldset } from "./fieldset.js";
import { autoDispose } from "./autoDispose.js";
import { rnForm } from "./form.js";

const mounted = new WeakMap();

function mountOne(el, initFn) {
  if (!el || mounted.has(el)) return;
  const cleanup = initFn(el) || (() => {});
  mounted.set(el, cleanup);

  autoDispose(el, () => {
    const c = mounted.get(el);
    mounted.delete(el);
    try { c && c(); } catch {}
  });
}

function scan(root) {
  if (!root || !root.querySelectorAll) return;

  const forms = root.querySelectorAll("[rn-form], .rn-form");
  for (let i = 0; i < forms.length; i++) mountOne(forms[i], rnForm);

  const fields = root.querySelectorAll("[rn-field], .rn-field");
  for (let i = 0; i < fields.length; i++) mountOne(fields[i], rnField);

  const fieldsets = root.querySelectorAll("[rn-fieldset], .rn-fieldset");
  for (let i = 0; i < fieldsets.length; i++) mountOne(fieldsets[i], rnFieldset);
}


export function mountFormComponents(root = document) {
  if (typeof document === "undefined") return () => {};
  const base = (root && root.nodeType) ? root : document;

  scan(base);

  if (typeof MutationObserver !== "function") return () => {};
  const target = (base === document) ? document.documentElement : base;
  if (!target) return () => {};

  const mo = new MutationObserver((muts) => {
    for (let i = 0; i < muts.length; i++) {
      const added = muts[i].addedNodes;
      for (let j = 0; j < added.length; j++) {
        const node = added[j];
        if (!node || node.nodeType !== 1) continue;

             if (node.matches && node.matches("[rn-form], .rn-form")) mountOne(node, rnForm);
        if (node.matches && node.matches("[rn-field], .rn-field")) mountOne(node, rnField);
        if (node.matches && node.matches("[rn-fieldset], .rn-fieldset")) mountOne(node, rnFieldset);


        if (node.querySelectorAll) scan(node);
      }
    }
  });

  mo.observe(target, { childList: true, subtree: true });

  return () => {
    try { mo.disconnect(); } catch {}
  };
}
