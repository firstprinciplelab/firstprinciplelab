'use strict';

// Zero-cost hooks: arrays stay empty unless .use() attaches handlers.
const buckets = Object.create(null);
const names = [
  'beforeEncrypt','afterEncrypt','beforeDecrypt','afterDecrypt',
  'beforeSign','afterSign','beforeVerify','afterVerify',
  'beforeKdf','afterKdf','onError'
];
for (const n of names) { buckets[n] = []; }

const metricsSinks = []; // optional external metrics integrators

function has(name) {
  if (typeof name !== 'string') { return false; }
  if (Object.prototype.hasOwnProperty.call(buckets, name) === false) { return false; }
  return buckets[name].length > 0;
}

function emit(name, ctx) {
  if (has(name) === false) { return; }
  const arr = buckets[name];
  for (let i = 0; i < arr.length; i++) {
    try { arr[i](ctx); } catch (_) { /* never throw from hooks */ }
  }
}

function emitMetric(metricName, labels, value) {
  if (metricsSinks.length === 0) { return; }
  for (let i = 0; i < metricsSinks.length; i++) {
    try { metricsSinks[i](metricName, labels || {}, value); } catch (_) {}
  }
}

function use(plugin, opts) {
  if (plugin == null) { return; }
  const order = (opts && typeof opts.order === 'number') ? opts.order : 0;
  for (const key of Object.keys(buckets)) {
    if (typeof plugin[key] === 'function') {
      buckets[key].push(plugin[key]);
      // store order meta (stable insertion sort not necessary for small lists)
      // we keep a parallel array for orders:
      if (typeof buckets[key]._orders === 'undefined') { buckets[key]._orders = []; }
      buckets[key]._orders.push(order);
      // sort by order ascending (stable for small n)
      const zipped = buckets[key].map((fn, idx) => ({ fn, ord: buckets[key]._orders[idx] }));
      zipped.sort((a, b) => (a.ord - b.ord));
      buckets[key] = zipped.map(z => z.fn);
      buckets[key]._orders = zipped.map(z => z.ord);
    }
  }
  if (typeof plugin.metric === 'function') {
    metricsSinks.push(plugin.metric);
  }
}

export default {
  has, emit, emitMetric, use,
  _buckets: buckets // exposed for advanced introspection/testing (read-only by convention)
};


