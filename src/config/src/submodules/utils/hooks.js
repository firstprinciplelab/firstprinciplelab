'use strict';

function createHooks() {
  const bag = Object.create(null);
  const names = ['beforeRead', 'afterRead', 'beforeParse', 'afterParse', 'beforeMerge', 'afterMerge', 'onError'];
  for (let i = 0; i < names.length; i += 1) bag[names[i]] = [];

  function on(name, fn) {
    if (bag[name] === undefined) return;
    if (typeof fn === 'function') bag[name].push(fn);
  }

  async function run(name) {
    const list = bag[name];
    if (!list || list.length === 0) return;
    const args = Array.prototype.slice.call(arguments, 1);
    for (let i = 0; i < list.length; i += 1) {
      try {
        const res = list[i].apply(null, args);
        if (res && typeof res.then === 'function') { await res; }
      } catch (e) {
        if (name !== 'onError') {
          await run('onError', e, name, args);
        }
      }
    }
  }

  return { on, run };
}

export default { createHooks };
export  { createHooks };


