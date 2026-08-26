'use strict';
export function formatPrometheus(metrics, options = {}) {
  if (metrics && typeof metrics.toPrometheus === 'function') return metrics.toPrometheus(options);
  return '';
}
export default formatPrometheus;
