'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "uploads.multipart",
  "file": "uploads/multipart.rnv",
  "hash": "efaee5dd9dff25b6f32408a7e76856f4bb30649fc181613b337aabc187bb7b3a",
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
_out += "<form id=\"multipart-form\" enctype=\"multipart/form-data\">\n  <input name=\"title\" placeholder=\"Image title\" />\n  <input name=\"image\" type=\"file\" accept=\"image/*\" required />\n  <button type=\"submit\">Upload multipart</button>\n</form>\n\n<pre id=\"multipart-result\"></pre>\n\n<script type=\"module\">\n  const form = document.querySelector('#multipart-form');\n  const result = document.querySelector('#multipart-result');\n\n  form.addEventListener('submit', async (event) => {\n    event.preventDefault();\n\n    const body = new FormData(form);\n\n    const response = await fetch('/api/uploads/multipart-image', {\n      method: 'POST',\n      body,\n    });\n\n    const data = await response.json();\n    result.textContent = JSON.stringify(data, null, 2);\n  });\n</script>";
return _out;
}
