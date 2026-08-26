'use strict';

// Legacy reporter registry retained for backward compatibility.
// The authoritative enterprise reporter system lives in src/reporters/*.mjs.
const builtIn = require('../reporters');

function loadReporters(names = []) {
  return names.map((descriptor) => {
    const name = typeof descriptor === 'object' && descriptor ? descriptor.name : descriptor;
    if (typeof name !== 'string' || !name) return null;
    if (typeof builtIn[name] === 'function') return builtIn[name];
    try {
      const loaded = require(name);
      return loaded?.default || loaded;
    } catch {
      return null;
    }
  }).filter((reporter) => typeof reporter === 'function');
}

function registerReporter(name, reporter) {
  if (typeof name !== 'string' || !name.trim()) throw new TypeError('Reporter name must be a non-empty string.');
  if (typeof reporter !== 'function') throw new TypeError(`Reporter '${name}' must be a function.`);
  builtIn[name] = reporter;
  return reporter;
}

module.exports = { loadReporters, registerReporter };
