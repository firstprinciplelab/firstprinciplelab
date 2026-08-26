'use strict';

const asyncMatchers = {
  async toBeResolved(actual) {
    try { await actual; return true; } catch { return false; }
  },
  async toBeRejected(actual) {
    try { await actual; return false; } catch { return true; }
  }
};

asyncMatchers.toBeResolved._message = () => 'Expected promise to be resolved';
asyncMatchers.toBeRejected._message = () => 'Expected promise to be rejected';

module.exports = { asyncMatchers };
