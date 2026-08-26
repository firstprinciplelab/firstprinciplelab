import { performance } from "perf_hooks";

"use strict";// moved import for { performance }

function create() {
  const start = performance.now();
  const marks = new Map();
  return {
    mark(name){ marks.set(name, performance.now()); },
    end(name){ const s = marks.get(name) || start; return performance.now() - s; },
    header(){
      const entries = [];
      marks.forEach((s, name) => { const dur = performance.now() - s; entries.push(`${name};dur=${dur.toFixed(2)}`); });
      const total = performance.now() - start;
      entries.unshift(`app;dur=${total.toFixed(2)}`);
      return entries.join(", ");
    }
  };
}

export  { create };
export default create ;
