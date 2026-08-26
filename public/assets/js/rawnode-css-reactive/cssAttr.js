
'use strict';

// resources/assets/js/rawnode-css-reactive/cssAttr.js

import { domBatch } from "./domBatch.js";
import { autoDispose } from "./autoDispose.js";
import { watch } from "./watch.js";

export function cssAttr(el, name, value) {
  if (!el || !el.setAttribute) return () => {};

  const apply = (v) => {
    if (!el || !el.setAttribute) return;
    if (v === false || v == null) {
      el.removeAttribute(name);
    } else if (v === true) {
      el.setAttribute(name, "");
    } else {
      el.setAttribute(name, String(v));
    }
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
