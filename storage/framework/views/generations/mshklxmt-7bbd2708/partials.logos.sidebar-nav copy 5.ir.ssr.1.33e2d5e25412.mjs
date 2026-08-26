'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "partials.logos.sidebar-nav copy 5",
  "file": "partials/logos/sidebar-nav copy 5.rnv",
  "hash": "33e2d5e2541204c03a56c90c135127c8c8fb7d7ec392b432b74d163cd29c1118",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<svg\n  width=\"32\"\n  height=\"22\"\n  viewBox=\"0 0 32 22\"\n  fill=\"none\"\n  xmlns=\"http://www.w3.org/2000/svg\"\n  role=\"img\"\n  aria-labelledby=\"mav-logo-title mav-logo-desc\"\n>\n  <title id=\"mav-logo-title\">Mama Africa VIP</title>\n  <desc id=\"mav-logo-desc\">Compact Mama Africa VIP brand mark with an Africa-shaped cutout.</desc>\n\n  <defs>\n    <mask id=\"mav-africa-cutout\" maskUnits=\"userSpaceOnUse\" x=\"0\" y=\"0\" width=\"32\" height=\"22\">\n      <rect width=\"32\" height=\"22\" fill=\"white\" />\n\n      <!-- Simplified Africa silhouette, cut out from the original compact mark. -->\n      <path\n        d=\"M15.96 2.75C17.34 2.79 18.82 3.44 19.74 4.63L19.07 6.06L20.12 7.59L19.08 9.02L18.79 11.02L17.77 11.97L17.2 14.86L15.93 18.3L14.7 16.17L13.18 14.88L13.43 12.61L12.2 11.17L12.72 9.33L11.92 7.79L13.03 6.29L13.36 4.82C14.03 3.81 14.92 3.04 15.96 2.75Z\"\n        fill=\"black\"\n      />\n\n      <!-- Madagascar accent. -->\n      <path d=\"M19.3 12.9L19.78 13.45L19.6 14.43L19.16 15.02L18.94 14.1L19.3 12.9Z\" fill=\"black\" />\n\n      <!-- Three small diamonds subtly reference VIP. -->\n      <path d=\"M12.55 19.34L13.1 18.79L13.65 19.34L13.1 19.89L12.55 19.34Z\" fill=\"black\" />\n      <path d=\"M15.45 20L16 19.45L16.55 20L16 20.55L15.45 20Z\" fill=\"black\" />\n      <path d=\"M18.35 19.34L18.9 18.79L19.45 19.34L18.9 19.89L18.35 19.34Z\" fill=\"black\" />\n    </mask>\n  </defs>\n\n  <g mask=\"url(#mav-africa-cutout)\">\n    <path\n      fill-rule=\"evenodd\"\n      clip-rule=\"evenodd\"\n      d=\"M0.00172773 0V6.85398C0.00172773 6.85398 -0.133178 9.01207 1.98092 10.8388L13.6912 21.9964L19.7809 21.9181L18.8042 9.88248L16.4951 7.17289L9.23799 0H0.00172773Z\"\n      fill=\"#D4AF37\"\n    />\n    <path\n      fill-rule=\"evenodd\"\n      clip-rule=\"evenodd\"\n      d=\"M7.77295 16.3566L23.6563 0H32V6.88383C32 6.88383 31.8262 9.17836 30.6591 10.4057L19.7824 22H13.6938L7.77295 16.3566Z\"\n      fill=\"#D4AF37\"\n    />\n  </g>\n</svg>\n";
return _out;
}
