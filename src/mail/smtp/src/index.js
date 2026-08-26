const { createSMTP } = require('./transport/smtp.js');
/**
 * Provider factory (example).
 */
function create(config={}) {
  // Return uniform interface
  return createSMTP(config);
}
module.exports = { create };


