
'use strict';

// resources/assets/js/rawnode-css-reactive/cssVar.js

import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";
import { watch } from "./watch.js";

export function cssVarSync(el, name, value) {
  if (!el || !el.style) return;
  const prop = name.startsWith("--") ? name : `--${name}`;
  if (value === false || value == null) el.style.removeProperty(prop);
  else el.style.setProperty(prop, String(value));
}

export function cssVar(el, name, value) {
  if (!el || !el.style) return () => {};

  const prop = name.startsWith("--") ? name : `--${name}`;

  const apply = (v) => {
    if (!el || !el.style) return;
    if (v === false || v == null) el.style.removeProperty(prop);
    else el.style.setProperty(prop, String(v));
  };

  if (typeof value !== "function") {
    apply(value);
    return () => {};
  }

  const stop = watch(
    () => value(),
    (next) => domBatch(() => apply(next)),
    { el }
  );

  const off = autoDispose(el, stop);

  return () => {
    off();
    stop();
  };
}

