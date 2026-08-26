'use strict';
const escapeHtml=(value)=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
const sourceOf=(host)=>host.querySelector('script[type="text/plain"]')?.textContent ?? host.textContent ?? '';

export default class CodeTerminal extends HTMLElement { connectedCallback(){if(this.dataset.ready)return;this.dataset.ready='true';const prompt=this.getAttribute('prompt')||'$';this.innerHTML=`<div role="region" aria-label="Terminal transcript"><pre><code><span aria-hidden="true">${escapeHtml(prompt)} </span>${escapeHtml(sourceOf(this))}</code></pre></div>`;} }
if(!customElements.get('code-terminal'))customElements.define('code-terminal',CodeTerminal);
