'use strict';

function createMockFunction(implementation) {
  let current = implementation;
  const once = [];
  const state = { calls: [], contexts: [], instances: [], results: [], invocationCallOrder: [], lastCall: undefined };
  let sequence = 0;
  function fn(...args) {
    state.calls.push(args); state.contexts.push(this); state.instances.push(new.target ? this : undefined);
    state.lastCall = args; state.invocationCallOrder.push(++sequence);
    const selected = once.length ? once.shift() : current;
    try { const value = typeof selected === 'function' ? selected.apply(this, args) : undefined; state.results.push({ type: 'return', value }); return value; }
    catch (error) { state.results.push({ type: 'throw', value: error }); throw error; }
  }
  Object.defineProperty(fn, 'mock', { enumerable: true, value: state });
  Object.assign(fn, {
    calls: state.calls,
    reset() { return fn.mockClear(); },
    mockClear() { for (const key of ['calls', 'contexts', 'instances', 'results', 'invocationCallOrder']) state[key].length = 0; state.lastCall = undefined; return fn; },
    mockReset() { fn.mockClear(); current = undefined; once.length = 0; return fn; },
    mockRestore() { return fn.mockReset(); },
    mockImplementation(value) { current = value; return fn; },
    mockImplementationOnce(value) { once.push(value); return fn; },
    mockReturnValue(value) { current = () => value; return fn; },
    mockReturnValueOnce(value) { once.push(() => value); return fn; },
    mockResolvedValue(value) { current = () => Promise.resolve(value); return fn; },
    mockResolvedValueOnce(value) { once.push(() => Promise.resolve(value)); return fn; },
    mockRejectedValue(value) { current = () => Promise.reject(value); return fn; },
    mockRejectedValueOnce(value) { once.push(() => Promise.reject(value)); return fn; },
  });
  return fn;
}

module.exports = { createMockFunction, createMock: createMockFunction, fn: createMockFunction };
