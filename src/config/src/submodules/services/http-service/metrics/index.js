'use strict';

function Metrics(registry) {
  this.registry = registry || null;
  this.counters = Object.create(null);
  this.histograms = Object.create(null);
  this.defaultDurationBuckets = [0.005,0.01,0.025,0.05,0.1,0.25,0.5,1,2,5];
}

Metrics.prototype._key = function _key(name, labels) {
  if (labels === undefined || labels === null) return name;
  const parts = [name];
  const keys = Object.keys(labels).sort();
  for (let i = 0; i < keys.length; i += 1) {
    parts.push(keys[i] + '=' + String(labels[keys[i]]));
  }
  return parts.join('|');
};

Metrics.prototype.inc = function inc(name, labels, by) {
  const key = this._key(name, labels);
  if (this.counters[key] === undefined) this.counters[key] = 0;
  const delta = typeof by === 'number' ? by : 1;
  this.counters[key] += delta;
  return this.counters[key];
};

Metrics.prototype.observe = function observe(name, labels, seconds, buckets) {
  const b = Array.isArray(buckets) === true ? buckets : this.defaultDurationBuckets;
  const key = this._key(name, labels);
  if (this.histograms[key] === undefined) {
    this.histograms[key] = { buckets: b.slice(0), counts: new Array(b.length).fill(0), sum: 0, count: 0 };
  }
  const h = this.histograms[key];
  let placed = false;
  for (let i = 0; i < h.buckets.length; i += 1) {
    if (seconds <= h.buckets[i]) {
      h.counts[i] += 1;
      placed = true;
      break;
    }
  }
  if (placed === false) {
    // overflow bucket not stored separately; count still increases
  }
  h.sum += seconds;
  h.count += 1;
  return h.count;
};

Metrics.prototype.snapshot = function snapshot() {
  return { counters: this.counters, histograms: this.histograms };
};

export default Metrics;
export { Metrics };


