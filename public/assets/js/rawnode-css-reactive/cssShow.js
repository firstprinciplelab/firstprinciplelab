'use strict';

// resources/assets/js/rawnode-css-reactive/cssShow.js


import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";
import { watch } from "./watch.js";

export function cssShowSync(el, value, display = "") {
  if (!el || !el.style) return;
  el.style.display = !!value ? display : "none";
}

export function cssShow(el, value, display = "") {
  if (!el || !el.style) return () => {};

  const apply = (v) => {
    if (!el || !el.style) return;
    el.style.display = v ? display : "none";
  };

  if (typeof value !== "function") {
    apply(!!value);
    return () => {};
  }

  const stop = watch(
    () => !!value(),
    (next) => domBatch(() => apply(next)),
    { el }
  );

  const off = autoDispose(el, stop);

  return () => {
    off();
    stop();
  };
}
