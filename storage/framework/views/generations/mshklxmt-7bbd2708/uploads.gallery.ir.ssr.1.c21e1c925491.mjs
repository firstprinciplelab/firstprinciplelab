'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "uploads.gallery",
  "file": "uploads/gallery.rnv",
  "hash": "c21e1c9254918d1bee9a231063892bb30c99db45df71558667aebfb472a11e1e",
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
_out += "<form id=\"gallery-form\">\n  <input\n    id=\"gallery-files\"\n    type=\"file\"\n    accept=\"image/png,image/jpeg,image/webp,image/gif\"\n    multiple\n    required\n  />\n\n  <button type=\"submit\">Upload gallery</button>\n</form>\n\n<ul id=\"gallery-output\"></ul>\n\n<script type=\"module\">\n  const form = document.querySelector('#gallery-form');\n  const input = document.querySelector('#gallery-files');\n  const output = document.querySelector('#gallery-output');\n\n  form.addEventListener('submit', async (event) => {\n    event.preventDefault();\n\n    output.textContent = '';\n\n    for (const file of input.files || []) {\n      const item = document.createElement('li');\n      item.textContent = `Uploading ${file.name}...`;\n      output.appendChild(item);\n\n      try {\n        const response = await fetch('/api/uploads/gallery', {\n          method: 'PUT',\n          headers: {\n            'content-type': file.type || 'application/octet-stream',\n            'x-file-name': encodeURIComponent(file.name),\n            'x-file-size': String(file.size),\n          },\n          body: file,\n        });\n\n        const data = await response.json();\n\n        if (!response.ok) {\n          throw new Error(data.message || data.error || 'Upload failed.');\n        }\n\n        item.innerHTML = `\n          Uploaded:\n          <a href=\"${data.url}\" target=\"_blank\" rel=\"noopener noreferrer\">${file.name}</a>\n        `;\n      } catch (error) {\n        item.textContent = `${file.name}: ${error.message}`;\n      }\n    }\n  });\n</script>";
return _out;
}
