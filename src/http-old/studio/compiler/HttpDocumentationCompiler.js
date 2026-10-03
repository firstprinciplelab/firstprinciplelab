'use strict';
export class HttpDocumentationCompiler { compile(options={}){const endpoints=(options.definitions||[]).filter((entry)=>entry.kind==='endpoint');const lines=['# RawNode HTTP Contract',''];for(const endpoint of endpoints){lines.push(`## ${endpoint.name}`,'',`
\`${endpoint.method} ${endpoint.path}\``, '', `Contract: \`${endpoint.id}@${endpoint.version}\``, '', `Request limit: ${endpoint.request?.maxBytes||0} bytes`, '', `Response: ${endpoint.response?.status||200} (${endpoint.response?.mode||'json'})`, '');}return `${lines.join('\n')}\n`;}}
export default HttpDocumentationCompiler;
