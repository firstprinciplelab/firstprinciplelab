'use strict';

// resources/assets/js/rawnode-css-reactive/field.js

import { cssAttr } from "./cssAttr.js";
import { watch } from "./watch.js";
import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";

import { ensureId, tokens, toBool, setAriaListAttr } from "./a11y.js";


// let _uid = 0;

// function uid(prefix) {
//   _uid += 1;
//   const rand =
//     (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
//       ? crypto.randomUUID()
//       : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
//   return `${prefix}-${_uid}-${rand}`;
// }

// function ensureId(el, prefix) {
//   if (!el || !el.getAttribute || !el.setAttribute) return null;
//   const existing = el.getAttribute("id");
//   if (existing) return existing;
//   const id = uid(prefix);
//   try { el.setAttribute("id", id); } catch {}
//   return id;
// }

// function tokens(str) {
//   if (!str) return [];
//   return String(str).trim().split(/\s+/g).filter(Boolean);
// }

// function toBool(v) {
//   if (typeof v === "function") return !!v();
//   if (v == null) return null; // "unset"
//   return !!v;
// }

// function setAriaListAttr(el, name, nextTokens) {
//   if (!el || !el.setAttribute) return;
//   const clean = Array.from(new Set(nextTokens)).filter(Boolean);
//   if (!clean.length) el.removeAttribute(name);
//   else el.setAttribute(name, clean.join(" "));
// }

/**
 * rnField(fieldEl, spec?)
 *
 * - Wires label <-> control (id/for or aria-labelledby)
 * - Wires help/hint into aria-describedby
 * - Optionally drives rn-error/rn-success/rn-disabled/rn-required via reactive getters
 *
 * spec: {
 *   error?: boolean | () => boolean,
 *   success?: boolean | () => boolean,
 *   disabled?: boolean | () => boolean,
 *   required?: boolean | () => boolean,
 * }
 */
export function rnField(fieldEl, spec = {}) {
  if (!fieldEl || !fieldEl.querySelector) return () => {};

  const control =
    fieldEl.querySelector("[rn-control]") ||
    fieldEl.querySelector(".rn-input, .rn-select, textarea, input, select");

  if (!control) return () => {};

  const label =
    fieldEl.querySelector("label.rn-label, label, .rn-label");

  const hintEls = Array.from(
    fieldEl.querySelectorAll(".rn-hint, .rn-help:not([rn-error]):not([rn-success])")
  );
  const errEls = Array.from(fieldEl.querySelectorAll(".rn-help[rn-error]"));
  const okEls  = Array.from(fieldEl.querySelectorAll(".rn-help[rn-success]"));

  const controlId = control.getAttribute("id") || ensureId(control, "rn-control");

  // Connect label
  if (label) {
    const tag = (label.tagName || "").toUpperCase();
    if (tag === "LABEL") {
      try { label.setAttribute("for", controlId); } catch {}
    } else {
      const labelId = label.getAttribute("id") || ensureId(label, "rn-label");
      const base = tokens(control.getAttribute("aria-labelledby"));
      setAriaListAttr(control, "aria-labelledby", [...base, labelId]);
    }
  }

  // Ensure ids for messaging nodes (so aria-describedby can reference them)
  const hintIds = hintEls.map((el) => el.getAttribute("id") || ensureId(el, "rn-hint"));
  const errIds  = errEls.map((el)  => el.getAttribute("id") || ensureId(el, "rn-error"));
  const okIds   = okEls.map((el)   => el.getAttribute("id") || ensureId(el, "rn-success"));

  const baseDescribedBy = tokens(control.getAttribute("aria-describedby"));

  const hasError = () => {
    const v = toBool(spec.error);
    if (v != null) return v;
    return (
      fieldEl.hasAttribute("rn-error") ||
      control.hasAttribute("rn-error") ||
      control.getAttribute("aria-invalid") === "true"
    );
  };

  const hasSuccess = () => {
    const v = toBool(spec.success);
    if (v != null) return v;
    return fieldEl.hasAttribute("rn-success") || control.hasAttribute("rn-success");
  };

  const isDisabled = () => {
    const v = toBool(spec.disabled);
    if (v != null) return v;
    return (
      fieldEl.hasAttribute("rn-disabled") ||
      control.hasAttribute("disabled") ||
      control.getAttribute("aria-disabled") === "true"
    );
  };

  const isRequired = () => {
    const v = toBool(spec.required);
    if (v != null) return v;
    return fieldEl.hasAttribute("rn-required") || control.hasAttribute("required");
  };

  const updateAria = () => {
    // Compose aria-describedby:
    // base + (hint/neutral help) + (error OR success)
    const ids = [...baseDescribedBy, ...hintIds];
    if (hasError()) ids.push(...errIds);
    else if (hasSuccess()) ids.push(...okIds);

    setAriaListAttr(control, "aria-describedby", ids);

    // Keep ARIA aligned when wrapper states are on
    if (hasError()) control.setAttribute("aria-invalid", "true");
    else if ("error" in spec) control.removeAttribute("aria-invalid");

    if (isDisabled()) control.setAttribute("aria-disabled", "true");
    else if ("disabled" in spec) control.removeAttribute("aria-disabled");
  };

  // Initial setup
  updateAria();

  const cleanups = [];

  // Optional reactive bindings (only if user opted-in via spec.*)
  if ("error" in spec) {
    cleanups.push(cssAttr(fieldEl, "rn-error", () => !!toBool(spec.error)));
    cleanups.push(cssAttr(control, "aria-invalid", () => toBool(spec.error) ? "true" : null));
  }

  if ("success" in spec) {
    cleanups.push(cssAttr(fieldEl, "rn-success", () => !!toBool(spec.success)));
    cleanups.push(cssAttr(control, "rn-success", () => !!toBool(spec.success)));
  }

  if ("disabled" in spec) {
    cleanups.push(cssAttr(fieldEl, "rn-disabled", () => !!toBool(spec.disabled)));
    cleanups.push(cssAttr(control, "disabled", () => !!toBool(spec.disabled)));
    cleanups.push(cssAttr(control, "aria-disabled", () => toBool(spec.disabled) ? "true" : null));
  }

  if ("required" in spec) {
    cleanups.push(cssAttr(fieldEl, "rn-required", () => !!toBool(spec.required)));
    cleanups.push(cssAttr(control, "required", () => !!toBool(spec.required)));
  }

  // Update aria-describedby when (error|success) changes, but only if we actually have those nodes.
  const needsStateWatch =
    (("error" in spec) || ("success" in spec)) && (errIds.length || okIds.length);

  if (needsStateWatch) {
    const stop = watch(
      () => `${hasError()}|${hasSuccess()}`,
      () => domBatch(updateAria),
      { el: fieldEl }
    );
    const off = autoDispose(fieldEl, stop);
    cleanups.push(() => { off(); stop(); });
  }

  return () => {
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i](); } catch {}
    }
  };
}
