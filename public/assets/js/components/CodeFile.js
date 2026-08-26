'use strict';
const escapeHtml=(value)=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
const sourceOf=(host)=>host.querySelector('script[type="text/plain"]')?.textContent ?? host.textContent ?? '';

export default class CodeFile extends HTMLElement { connectedCallback(){if(this.dataset.ready)return;this.dataset.ready='true';const file=this.getAttribute('file')||'Code';this.innerHTML=`<figure><figcaption>${escapeHtml(file)}</figcaption><pre><code>${escapeHtml(sourceOf(this))}</code></pre></figure>`;} }
if(!customElements.get('code-file'))customElements.define('code-file',CodeFile);
