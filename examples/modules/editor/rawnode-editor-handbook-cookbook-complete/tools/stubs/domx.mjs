'use strict';

export function domx(node) {
  return {
    text(value) {
      if (node) node.textContent = String(value ?? '');
      return this;
    },
    attr(name, value) {
      node?.setAttribute?.(name, String(value));
      return this;
    },
    on(name, handler, options) {
      node?.addEventListener?.(name, handler, options);
      return this;
    },
    off(name, handler, options) {
      node?.removeEventListener?.(name, handler, options);
      return this;
    },
  };
}

export default domx;
