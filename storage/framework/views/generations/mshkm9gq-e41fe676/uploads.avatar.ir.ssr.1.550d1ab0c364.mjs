'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "uploads.avatar",
  "file": "uploads/avatar.rnv",
  "hash": "550d1ab0c36417edf995ee382ae0e97bb877a3f0fc16e72f709fcf49b6af7b8f",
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
_out += "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\" />\n  <title>Upload Avatar</title>\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n</head>\n<body>\n  <main>\n    <h1>Upload avatar</h1>\n\n    <form id=\"avatar-form\">\n      <input\n        id=\"avatar\"\n        name=\"avatar\"\n        type=\"file\"\n        accept=\"image/png,image/jpeg,image/webp,image/gif\"\n        required\n      />\n\n      <progress id=\"progress\" value=\"0\" max=\"100\" hidden></progress>\n      <button type=\"submit\">Upload</button>\n    </form>\n\n    <pre id=\"result\"></pre>\n    <img id=\"preview\" alt=\"Uploaded avatar preview\" style=\"max-width: 220px; display: none;\" />\n  </main>\n\n  <script type=\"module\">\n    const form = document.querySelector('#avatar-form');\n    const input = document.querySelector('#avatar');\n    const result = document.querySelector('#result');\n    const preview = document.querySelector('#preview');\n    const progress = document.querySelector('#progress');\n\n    form.addEventListener('submit', async (event) => {\n      event.preventDefault();\n\n      const file = input.files?.[0];\n      if (!file) return;\n\n      const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);\n      if (!allowed.has(file.type)) {\n        result.textContent = 'Only PNG, JPEG, WEBP, and GIF images are allowed.';\n        return;\n      }\n\n      const maxBytes = 5 * 1024 * 1024;\n      if (file.size > maxBytes) {\n        result.textContent = 'Image is too large. Max size is 5 MB.';\n        return;\n      }\n\n      progress.hidden = false;\n      progress.value = 0;\n\n      const response = await uploadWithProgress('/api/uploads/avatar', file, {\n        'content-type': file.type || 'application/octet-stream',\n        'x-file-name': encodeURIComponent(file.name),\n        'x-file-size': String(file.size),\n      }, (percent) => {\n        progress.value = percent;\n      });\n\n      const data = await response.json();\n      result.textContent = JSON.stringify(data, null, 2);\n\n      if (response.ok && data.url) {\n        preview.src = data.url;\n        preview.style.display = 'block';\n      }\n    });\n\n    function uploadWithProgress(url, file, headers, onProgress) {\n      return new Promise((resolve, reject) => {\n        const xhr = new XMLHttpRequest();\n\n        xhr.open('PUT', url);\n\n        for (const [key, value] of Object.entries(headers)) {\n          xhr.setRequestHeader(key, value);\n        }\n\n        xhr.upload.onprogress = (event) => {\n          if (!event.lengthComputable) return;\n          onProgress(Math.round((event.loaded / event.total) * 100));\n        };\n\n        xhr.onload = () => {\n          resolve(new Response(xhr.responseText, {\n            status: xhr.status,\n            statusText: xhr.statusText,\n            headers: { 'content-type': xhr.getResponseHeader('content-type') || 'application/json' },\n          }));\n        };\n\n        xhr.onerror = () => reject(new Error('Upload failed.'));\n        xhr.send(file);\n      });\n    }\n  </script>\n</body>\n</html>";
return _out;
}
