'use strict';
export class PrometheusFormatter {
  format(metrics) {
    if (typeof metrics?.prometheus === 'function') return metrics.prometheus();
    return '';
  }
}
export default PrometheusFormatter;
