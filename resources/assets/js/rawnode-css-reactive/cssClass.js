'use strict';

// resources/assets/js/rawnode-css-reactive/cssClass.js

import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";
import { watch } from "./watch.js";

export function cssClassSync(el, className, value) {
  if (!el || !el.classList) return;
  el.classList.toggle(className, !!value);
}

export function cssClass(el, className, value) {
  if (!el || !el.classList) return () => {};

  const apply = (v) => {
    if (!el || !el.classList) return;
    el.classList.toggle(className, !!v);
  };

  if (typeof value !== "function") {
    apply(value);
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
