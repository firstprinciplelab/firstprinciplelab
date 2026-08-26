
'use strict';

// resources/assets/js/rawnode-css-reactive/bind.js

import { cssVar }   from "./cssVar.js";
import { cssClass } from "./cssClass.js";
import { cssAttr }  from "./cssAttr.js";
import { cssShow }  from "./cssShow.js";

export function bind(el, spec = {}) {
  const cleanups = [];

  if (spec.var) {
    for (const k in spec.var) {
      cleanups.push(cssVar(el, k, spec.var[k]));
    }
  }

  if (spec.class) {
    for (const k in spec.class) {
      cleanups.push(cssClass(el, k, spec.class[k]));
    }
  }

  if (spec.attr) {
    for (const k in spec.attr) {
      cleanups.push(cssAttr(el, k, spec.attr[k]));
    }
  }

  if ("show" in spec) {
    cleanups.push(cssShow(el, spec.show));
  }

  return () => {
    for (let i = 0; i < cleanups.length; i++) {
      try { cleanups[i](); } catch {}
    }
  };
}
