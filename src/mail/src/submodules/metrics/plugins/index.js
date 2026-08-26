// src/core/modules/mail/metrics/plugin.js
"use strict";

const MetricsTracker = require("./index");

// One-liner: MetricsTracker.plugin(provider, { labels:{provider:provider.name} })
module.exports = function plugin(provider, options) {
  return MetricsTracker.plugin(provider, options || {});
};

module.exports.MetricsTracker = MetricsTracker;


