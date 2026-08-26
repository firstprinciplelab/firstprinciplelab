/**
 * Minimal provider transport template: smtp
 * Uniform API: send(payload), verify(), health()
 * Supports dryRun: true to avoid network in tests.
 */
const https = require('https');

function createSMTP(config) {
  const state = { healthy: true };
  async function send(payload) {
    if (config.dryRun === true) return { ok: true, dryRun: true, payload };
    // Implement HTTPS request here (placeholder endpoint)
    return new Promise((resolve) => setTimeout(() => resolve({ ok: true, id: 'demo' }), 10));
  }
  async function verify() { return { ok: true }; }
  async function health() { return { ok: state.healthy }; }
  return { send, verify, health };
}
module.exports = { createSMTP };


