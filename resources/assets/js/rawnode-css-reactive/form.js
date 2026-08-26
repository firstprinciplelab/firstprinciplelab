"use strict";
// resources/assets/js/rawnode-css-reactive/form.js

import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";
import { ensureId } from "./a11y.js";

const HAS_DOC = (typeof document !== "undefined") && !!document.createElement;

function hasAttr(el, name) {
  return !!(el && el.hasAttribute && el.hasAttribute(name));
}

function textOf(el) {
  if (!el) return "";
  return String(el.textContent || "").replace(/\s+/g, " ").trim();
}

function prefersReducedMotion() {
  try {
    return !!(globalThis.matchMedia && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

function isUsableControl(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = String(el.tagName || "").toUpperCase();
  if (tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") return false;
  if (el.disabled) return false;

  if (tag === "INPUT") {
    const type = String(el.getAttribute("type") || "").toLowerCase();
    if (type === "hidden" || type === "submit" || type === "button" || type === "reset") return false;
  }

  return true;
}

function closestWrapper(control) {
  if (!control || !control.closest) return null;
  // Prefer fieldset for grouped controls.
  return (
    control.closest("[rn-fieldset], .rn-fieldset") ||
    control.closest("[rn-field], .rn-field") ||
    null
  );
}

function pickControlFromWrapper(wrapper) {
  if (!wrapper || !wrapper.querySelector) return null;

  // Prefer explicit marker
  let c = wrapper.querySelector("[rn-control]");
  if (isUsableControl(c)) return c;

  // Then native controls
  const list = wrapper.querySelectorAll("input, select, textarea");
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (!isUsableControl(el)) continue;
    return el;
  }
  return null;
}

function pickLabelText(wrapper, control) {
  if (wrapper && wrapper.matches?.("[rn-fieldset], .rn-fieldset")) {
    const legend = wrapper.querySelector("legend, .rn-legend, .rn-label");
    const t = textOf(legend);
    if (t) return t;
  }

  if (wrapper && wrapper.matches?.("[rn-field], .rn-field")) {
    const lab = wrapper.querySelector(".rn-label, label");
    const t = textOf(lab);
    if (t) return t;
  }

  if (control && control.labels && control.labels.length) {
    const t = textOf(control.labels[0]);
    if (t) return t;
  }

  if (control && control.getAttribute) {
    const aria = String(control.getAttribute("aria-label") || "").trim();
    if (aria) return aria;

    const name = String(control.getAttribute("name") || "").trim();
    if (name) return name;
  }

  return "This field";
}

function pickMessage(wrapper, control) {
  // If wrapper is in rn-error state, prefer rn-error help
  if (wrapper && wrapper.hasAttribute && wrapper.hasAttribute("rn-error")) {
    const errHelp = wrapper.querySelector?.(".rn-help[rn-error], .rn-hint[rn-error]");
    const t = textOf(errHelp);
    if (t) return t;

    const anyHelp = wrapper.querySelector?.(".rn-help, .rn-hint");
    const t2 = textOf(anyHelp);
    if (t2) return t2;
  }

  // Otherwise prefer native validation message
  if (control && typeof control.validationMessage === "string") {
    const vm = control.validationMessage.trim();
    if (vm) return vm;
  }

  // Finally a fallback
  return "Please check this field.";
}

function ensureAnchorId(control) {
  if (!control) return "";
  try {
    return ensureId(control, "rn-ctl-");
  } catch {
    if (!control.id) control.id = `rn-ctl-${Math.random().toString(36).slice(2, 9)}`;
    return control.id;
  }
}

function scrollAndFocus(target, wrapper, cfg) {
  if (!target) return;

  const reduced = prefersReducedMotion();
  const behavior = (cfg.smoothScroll && !reduced) ? "smooth" : "auto";

  try {
    const node = wrapper || target;
    if (node && node.scrollIntoView) {
      node.scrollIntoView({ behavior, block: "center", inline: "nearest" });
    }
  } catch {}

  try {
    target.focus({ preventScroll: true });
  } catch {
    try { target.focus(); } catch {}
  }
}

function ensureSummary(wrapper, form, cfg) {
  if (!HAS_DOC) return null;

  const existing =
    wrapper.querySelector?.("[rn-form-summary], .rn-form-summary") ||
    form.querySelector?.("[rn-form-summary], .rn-form-summary") ||
    null;

  const summary = existing || document.createElement("div");

  if (!existing) {
    summary.className = "rn-form-summary";
    summary.setAttribute("rn-form-summary", "");
    summary.hidden = true;

    const title = document.createElement("div");
    title.className = "rn-form-summary-title";
    title.textContent = cfg.summaryTitle || "Please fix the following:";
    summary.appendChild(title);

    const list = document.createElement("ul");
    list.className = "rn-form-summary-list";
    list.setAttribute("rn-form-summary-list", "");
    summary.appendChild(list);

    // Insert early in the form
    try { form.insertBefore(summary, form.firstChild); }
    catch { try { form.prepend(summary); } catch {} }
  } else {
    // Ensure list exists
    if (!summary.querySelector?.("[rn-form-summary-list], .rn-form-summary-list")) {
      const list = document.createElement("ul");
      list.className = "rn-form-summary-list";
      list.setAttribute("rn-form-summary-list", "");
      summary.appendChild(list);
    }
  }

  if (!summary.hasAttribute("role")) summary.setAttribute("role", "alert");
  if (!summary.hasAttribute("aria-live")) summary.setAttribute("aria-live", "polite");
  if (!summary.hasAttribute("tabindex")) summary.setAttribute("tabindex", "-1");

  const listEl = summary.querySelector("[rn-form-summary-list], .rn-form-summary-list");
  return { el: summary, list: listEl };
}

function collectNativeInvalid(form) {
  const out = [];
  const els = (form && form.elements) ? Array.from(form.elements) : [];
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (!isUsableControl(el)) continue;
    if (el.willValidate === false) continue;

    let invalid = false;
    try { invalid = (typeof el.checkValidity === "function") ? !el.checkValidity() : false; }
    catch { invalid = false; }

    if (invalid) out.push(el);
  }
  return out;
}

function collectAriaInvalid(form) {
  const list = form.querySelectorAll?.('[aria-invalid="true"]') || [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const el = list[i];
    if (isUsableControl(el)) out.push(el);
  }
  return out;
}

function dedupeControls(arr) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const el = arr[i];
    if (!el || seen.has(el)) continue;
    seen.add(el);
    out.push(el);
  }
  return out;
}

function collectWrapperErrors(form) {
  const out = [];
  const wrappers = form.querySelectorAll?.(
    "[rn-field][rn-error], .rn-field[rn-error], [rn-fieldset][rn-error], .rn-fieldset[rn-error]"
  ) || [];
  for (let i = 0; i < wrappers.length; i++) out.push(wrappers[i]);
  return out;
}

export function rnForm(rootEl, spec = {}) {
  if (!HAS_DOC || !rootEl) return () => {};

  const wrapper = rootEl;
  const form =
    (wrapper.tagName && wrapper.tagName.toUpperCase() === "FORM")
      ? wrapper
      : (wrapper.querySelector ? wrapper.querySelector("form") : null);

  if (!form || !form.addEventListener) return () => {};

  const cfg = {
    summary: !hasAttr(wrapper, "rn-no-summary") && !hasAttr(form, "rn-no-summary"),
    auto: !hasAttr(wrapper, "rn-no-auto") && !hasAttr(form, "rn-no-auto"),
    scroll: !hasAttr(wrapper, "rn-no-scroll") && !hasAttr(form, "rn-no-scroll"),
    smoothScroll: !hasAttr(wrapper, "rn-no-smooth") && !hasAttr(form, "rn-no-smooth"),
    focus: (hasAttr(wrapper, "rn-focus-summary") || hasAttr(form, "rn-focus-summary")) ? "summary" : "first",
    summaryTitle: String(wrapper.getAttribute?.("rn-summary-title") || form.getAttribute?.("rn-summary-title") || "").trim(),
    reportValidity: hasAttr(wrapper, "rn-report") || hasAttr(form, "rn-report"),
    ...spec
  };

  let disposed = false;
  const cleanups = [];

  const summary = cfg.summary ? ensureSummary(wrapper, form, cfg) : null;
  let lastIssues = [];

  const setSubmitted = (yes) => {
    if (yes) {
      wrapper.setAttribute("rn-submitted", "");
      form.setAttribute("rn-submitted", "");
    } else {
      wrapper.removeAttribute("rn-submitted");
      form.removeAttribute("rn-submitted");
    }
  };

  const isSubmitted = () => hasAttr(wrapper, "rn-submitted") || hasAttr(form, "rn-submitted");

  const setInvalidState = (yes) => {
    if (yes) {
      wrapper.setAttribute("rn-invalid", "");
      form.setAttribute("rn-invalid", "");
    } else {
      wrapper.removeAttribute("rn-invalid");
      form.removeAttribute("rn-invalid");
    }
  };

  const markAutoInvalid = (control) => {
    if (!control || !cfg.auto) return;

    if (!control.hasAttribute("aria-invalid")) {
      control.setAttribute("aria-invalid", "true");
      control.dataset.rnAutoInvalid = "1";
    }

    const w = closestWrapper(control);
    if (w && !w.hasAttribute("rn-error")) {
      w.setAttribute("rn-error", "");
      w.dataset.rnAutoError = "1";
    }
  };

  const clearAutoInvalidIfValid = (control) => {
    if (!control || !cfg.auto) return;

    if (control.dataset && control.dataset.rnAutoInvalid) {
      let ok = false;
      try { ok = (typeof control.checkValidity === "function") ? control.checkValidity() : true; }
      catch { ok = true; }

      if (ok) {
        control.removeAttribute("aria-invalid");
        delete control.dataset.rnAutoInvalid;

        const w = closestWrapper(control);
        if (w && w.dataset && w.dataset.rnAutoError) {
          const stillInvalid =
            !!(w.querySelector?.(":invalid")) ||
            !!(w.querySelector?.('[aria-invalid="true"][data-rn-auto-invalid]'));
          if (!stillInvalid) {
            w.removeAttribute("rn-error");
            delete w.dataset.rnAutoError;
          }
        }
      }
    }
  };

  const computeIssues = () => {
    const submitted = isSubmitted();

    // Only show native constraint errors after submit attempt
    const nativeInvalid = submitted ? collectNativeInvalid(form) : [];

    // Always include aria-invalid (server/JS-set) and wrapper rn-error
    const ariaInvalid = collectAriaInvalid(form);
    const controls = dedupeControls([...nativeInvalid, ...ariaInvalid]);

    const issues = [];
    const seenWrappers = new Set();

    for (let i = 0; i < controls.length; i++) {
      const c = controls[i];
      const w = closestWrapper(c);
      if (w) seenWrappers.add(w);

      const id = ensureAnchorId(c);
      issues.push({
        target: c,
        wrapper: w,
        id,
        label: pickLabelText(w, c),
        message: pickMessage(w, c),
      });
    }

    // Wrapper-driven issues (server errors that aren't native invalid yet)
    const wrappers = collectWrapperErrors(form);
    for (let i = 0; i < wrappers.length; i++) {
      const w = wrappers[i];
      if (seenWrappers.has(w)) continue;

      const target = pickControlFromWrapper(w);
      const id = target ? ensureAnchorId(target) : "";

      issues.push({
        target,
        wrapper: w,
        id,
        label: pickLabelText(w, target),
        message: pickMessage(w, target),
      });
    }

    return issues;
  };

  const renderSummary = (issues) => {
    if (!summary || !summary.el || !summary.list) return;

    while (summary.list.firstChild) summary.list.removeChild(summary.list.firstChild);

    if (!issues.length) {
      summary.el.hidden = true;
      return;
    }

    summary.el.hidden = false;

    for (let i = 0; i < issues.length; i++) {
      const it = issues[i];

      const li = document.createElement("li");
      const a = document.createElement("a");

      a.href = it.id ? `#${it.id}` : "#";
      if (it.id) a.dataset.rnTarget = it.id;

      const label = String(it.label || "Field").trim();
      const msg = String(it.message || "").trim();
      a.textContent = msg ? `${label} — ${msg}` : label;

      li.appendChild(a);
      summary.list.appendChild(li);
    }
  };

  let pending = false;
  const scheduleUpdate = () => {
    if (disposed || pending) return;
    pending = true;

    domBatch(() => {
      pending = false;
      if (disposed) return;

      const issues = computeIssues();
      lastIssues = issues;

      setInvalidState(issues.length > 0);
      renderSummary(issues);
    });
  };

  let focusQueued = false;
  const queueFocusToFirstIssue = () => {
    if (focusQueued) return;
    focusQueued = true;

    domBatch(() => {
      focusQueued = false;
      if (disposed) return;

      const issues = lastIssues || [];
      if (!issues.length) return;

      const first = issues[0];

      if (cfg.focus === "summary" && summary && summary.el) {
        try { summary.el.focus({ preventScroll: true }); }
        catch { try { summary.el.focus(); } catch {} }
        return;
      }

      if (cfg.scroll && first.target) {
        scrollAndFocus(first.target, first.wrapper, cfg);
      }
    });
  };

  // IMPORTANT: invalid submissions don't always fire "submit",
  // so we treat "invalid" as a submission attempt too.
  const handleInvalid = (e) => {
    const t = e && e.target;
    if (!isUsableControl(t)) return;

    setSubmitted(true);
    markAutoInvalid(t);

    scheduleUpdate();
    queueFocusToFirstIssue();
  };

  const handleSubmit = (e) => {
    setSubmitted(true);

    let valid = true;
    try { valid = (typeof form.checkValidity === "function") ? form.checkValidity() : true; }
    catch { valid = true; }

    scheduleUpdate();

    // In novalidate flows, submit can still fire while invalid.
    if (!valid) {
      try { e.preventDefault(); } catch {}

      if (cfg.reportValidity && typeof form.reportValidity === "function") {
        try { form.reportValidity(); } catch {}
      }

      queueFocusToFirstIssue();
      return;
    }

    // Valid: clear invalid state + hide summary
    setInvalidState(false);
    if (summary && summary.el) summary.el.hidden = true;
  };

  const handleInput = (e) => {
    const t = e && e.target;
    if (isUsableControl(t)) clearAutoInvalidIfValid(t);

    if (cfg.summary && isSubmitted()) scheduleUpdate();
  };

  const handleSummaryClick = (e) => {
    const a = e.target && e.target.closest ? e.target.closest("a[data-rn-target]") : null;
    if (!a) return;

    try { e.preventDefault(); } catch {}

    const id = a.dataset ? a.dataset.rnTarget : null;
    if (!id) return;

    const el = document.getElementById(id);
    if (!el) return;

    scrollAndFocus(el, closestWrapper(el), cfg);
  };

  form.addEventListener("invalid", handleInvalid, true);
  cleanups.push(() => form.removeEventListener("invalid", handleInvalid, true));

  form.addEventListener("submit", handleSubmit);
  cleanups.push(() => form.removeEventListener("submit", handleSubmit));

  form.addEventListener("input", handleInput, true);
  form.addEventListener("change", handleInput, true);
  cleanups.push(() => {
    form.removeEventListener("input", handleInput, true);
    form.removeEventListener("change", handleInput, true);
  });

  if (summary && summary.el) {
    summary.el.addEventListener("click", handleSummaryClick);
    cleanups.push(() => summary.el.removeEventListener("click", handleSummaryClick));
  }

  // Initial: show server errors (rn-error wrappers / aria-invalid), but NOT native required errors yet
  scheduleUpdate();

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i](); } catch {}
    }
  };

  // Auto dispose if removed (idempotent)
  const off = autoDispose(wrapper, cleanup);
  cleanups.push(() => { try { off(); } catch {} });

  return cleanup;
}
