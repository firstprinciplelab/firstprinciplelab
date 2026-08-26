"use strict";
// resources/assets/js/rawnode-css-reactive/fieldset.js

import { cssAttr } from "./cssAttr.js";
import { watch } from "./watch.js";
import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";
import { ensureId, tokens, toBool, setAriaListAttr } from "./a11y.js";

function pickLegend(root) {
  return (
    root.querySelector("legend.rn-legend, legend") ||
    root.querySelector(".rn-legend") ||
    root.querySelector(".rn-label")
  );
}

function pickControls(root, selector) {
  const sel = selector || '[rn-control], input[type="radio"], input[type="checkbox"]';
  const all = Array.from(root.querySelectorAll(sel));
  return all.filter((el) => {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === "INPUT") {
      const type = (el.getAttribute("type") || "").toLowerCase();
      return type === "radio" || type === "checkbox";
    }
    return el.matches && el.matches("[rn-control]");
  });
}

function isRadioGroup(controls) {
  let sawRadio = false;
  for (let i = 0; i < controls.length; i++) {
    const el = controls[i];
    if (!el || !el.tagName) continue;
    if (el.tagName.toUpperCase() !== "INPUT") continue;
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (type === "checkbox") return false;
    if (type === "radio") sawRadio = true;
  }
  return sawRadio;
}

export function rnFieldset(fieldsetEl, spec = {}) {
  if (!fieldsetEl || !fieldsetEl.querySelector) return () => {};

  const cleanups = [];

  const isNativeFieldset = (fieldsetEl.tagName || "").toUpperCase() === "FIELDSET";
  const legend = pickLegend(fieldsetEl);

  const hintEls = Array.from(
    fieldsetEl.querySelectorAll(".rn-hint, .rn-help:not([rn-error]):not([rn-success])")
  );
  const errEls = Array.from(fieldsetEl.querySelectorAll(".rn-help[rn-error]"));
  const okEls  = Array.from(fieldsetEl.querySelectorAll(".rn-help[rn-success]"));

  const hintIds = hintEls.map((el) => ensureId(el, "rn-hint")).filter(Boolean);
  const errIds  = errEls.map((el) => ensureId(el, "rn-err")).filter(Boolean);
  const okIds   = okEls.map((el) => ensureId(el, "rn-ok")).filter(Boolean);

  const controls = pickControls(fieldsetEl, spec.controls);
  const firstControl = controls[0] || null;

  // Non-native wrapper? Ensure proper group semantics.
  // (If you use a real <fieldset>, legend semantics are already native.)
  if (!isNativeFieldset) {
    if (!fieldsetEl.hasAttribute("role")) {
      fieldsetEl.setAttribute("role", isRadioGroup(controls) ? "radiogroup" : "group");
    }
    if (legend) {
      const legendId = ensureId(legend, "rn-legend");
      if (legendId) {
        const base = tokens(fieldsetEl.getAttribute("aria-labelledby"));
        setAriaListAttr(fieldsetEl, "aria-labelledby", [...base, legendId]);
      }
    }
  }

  const baseGroupDescribedBy = tokens(fieldsetEl.getAttribute("aria-describedby"));
  const baseFirstDescribedBy = firstControl ? tokens(firstControl.getAttribute("aria-describedby")) : [];

  const hasError = () => {
    const v = toBool(spec.error);
    if (v != null) return v;
    return fieldsetEl.hasAttribute("rn-error");
  };

  const hasSuccess = () => {
    const v = toBool(spec.success);
    if (v != null) return v;
    return fieldsetEl.hasAttribute("rn-success");
  };

  function updateDescribedBy() {
    // Group describedby (preferred: avoids repeating help on every option)
    const groupIds = [...baseGroupDescribedBy, ...hintIds];
    if (hasError()) groupIds.push(...errIds);
    else if (hasSuccess()) groupIds.push(...okIds);
    setAriaListAttr(fieldsetEl, "aria-describedby", groupIds);

    // Also apply to the FIRST control (so help is definitely announced on entry)
    if (firstControl) {
      const ctrlIds = [...baseFirstDescribedBy, ...hintIds];
      if (hasError()) ctrlIds.push(...errIds);
      else if (hasSuccess()) ctrlIds.push(...okIds);
      setAriaListAttr(firstControl, "aria-describedby", ctrlIds);
    }
  }

  // Initial
  updateDescribedBy();

  // Wrapper state propagation (same pattern as rnField)
  if ("error" in spec) {
    cleanups.push(cssAttr(fieldsetEl, "rn-error", () => !!toBool(spec.error)));
    cleanups.push(cssAttr(fieldsetEl, "aria-invalid", () => (toBool(spec.error) ? "true" : null)));
  }
  if ("success" in spec) {
    cleanups.push(cssAttr(fieldsetEl, "rn-success", () => !!toBool(spec.success)));
  }
  if ("disabled" in spec) {
    cleanups.push(cssAttr(fieldsetEl, "rn-disabled", () => !!toBool(spec.disabled)));
    if (isNativeFieldset) {
      cleanups.push(cssAttr(fieldsetEl, "disabled", () => !!toBool(spec.disabled)));
    } else {
      cleanups.push(cssAttr(fieldsetEl, "aria-disabled", () => (toBool(spec.disabled) ? "true" : null)));
    }
  }
  if ("required" in spec) {
    cleanups.push(cssAttr(fieldsetEl, "rn-required", () => !!toBool(spec.required)));
    cleanups.push(cssAttr(fieldsetEl, "aria-required", () => (toBool(spec.required) ? "true" : null)));

    // Native HTML validity for RADIO groups: set required on first radio only.
    const firstRadio = controls.find((c) =>
      (c.tagName || "").toUpperCase() === "INPUT" &&
      ((c.getAttribute("type") || "").toLowerCase() === "radio")
    );
    if (firstRadio) {
      cleanups.push(cssAttr(firstRadio, "required", () => !!toBool(spec.required)));
    }
  }

  // Keep describedby synced when error/success flips and there is something to show
  const needsStateWatch =
    (("error" in spec) || ("success" in spec)) &&
    (hintIds.length || errIds.length || okIds.length);

  if (needsStateWatch) {
    const stop = watch(
      () => `${hasError()}|${hasSuccess()}`,
      () => domBatch(updateDescribedBy),
      { el: fieldsetEl }
    );
    const off = autoDispose(fieldsetEl, stop);
    cleanups.push(() => { off(); stop(); });
  }

  return () => {
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i](); } catch {}
    }
  };
}
